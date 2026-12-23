/* 同林 · room.js —— 网页版的联机房间。
   和桌面版共用一套协议：topic = tonglin/v2/<6位码>，消息 = <发送者码>|<类型>|<参数…>
   所以手机和电脑能进同一间房。 */
(function (global) {
  'use strict';

  var T = global.TL.mqtt;
  var ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  function newCode() {
    var out = '';
    var buf = new Uint8Array(6);
    crypto.getRandomValues(buf);
    for (var i = 0; i < 6; i++) out += ALPHABET[buf[i] % ALPHABET.length];
    return out;
  }

  function looksLikeCode(c) {
    if (!c) return false;
    c = c.trim().replace(/\s/g, '').toUpperCase();
    if (c.length !== 6) return false;
    for (var i = 0; i < c.length; i++) if (ALPHABET.indexOf(c[i]) < 0) return false;
    return true;
  }

  function topicOf(code) {
    return 'tonglin/v2/' + code.toUpperCase();
  }

  function Room() {
    this.client = null;
    this.code = '';
    this.myCode = '';
    this.myName = '';
    this.peerCode = '';
    this.peerName = '';
    this.isHost = false;
    this.peerFound = false;
    this.lastPeerSeen = 0;
    this.peerTimeoutMs = 12000;      // 掉线判死阈值，可由外部设置
    this.lastTickSent = 0;
    this.announceTimer = 0;
    this.inbox = [];
    this.onLine = null;        // 收到对方消息（已拆封）
    this.onPeerJoin = null;    // 对方出现
    this.onClose = null;
  }

  Room.prototype.ready = function () {
    return this.client && this.client.connected && this.peerFound;
  };

  // 建房
  Room.prototype.host = function (code, myCode, myName, cb) {
    var self = this;
    self.code = code.toUpperCase();
    self.myCode = myCode;
    self.myName = myName;
    self.isHost = true;
    self._open(function (ok, err) {
      if (!ok) { cb(false, err); return; }
      self.hello();
      // 每隔几秒喊一声，让后来的人能找到
      self.announceTimer = setInterval(function () {
        if (!self.client || !self.client.connected) return;
        if (self.isHost) self.hello();
        self.client.ping();
      }, 4000);
      cb(true, null);
    });
  };

  // 加入：连上后等房主回 HELLO
  Room.prototype.join = function (code, myCode, myName, timeoutMs, cb) {
    var self = this;
    self.code = code.toUpperCase();
    self.myCode = myCode;
    self.myName = myName;
    self.isHost = false;
    self._open(function (ok, err) {
      if (!ok) { cb(false, err); return; }
      self.hello();

      self.announceTimer=setInterval(function(){
        if(self.client && self.client.connected){ self.hello();
          if(self.peerFound&&typeof self.myReady==='boolean')self.send(self.myReady?'READY':'UNREADY',1,self.ticket||'');
          self.client.ping(); }
      },4000);
      var waited = 0;
      var timer = setInterval(function () {
        waited += 200;
        if (self.peerFound) {
          clearInterval(timer);
          cb(true, null);
          return;
        }
        if (waited >= timeoutMs) {
          clearInterval(timer);
          self.close();
          cb(false, '房间码 ' + self.code + ' 没人应答');
        }
      }, 200);
    });
  };

  Room.prototype._open = function (cb) {
    var self = this;
    var brokers = T.BROKERS.slice(0,1);
    var i = 0;

    function tryNext() {
      if (i >= brokers.length) { cb(false, '连不上公共服务器'); return; }
      var url = brokers[i++];
      self.client = new T.Client();
      self.client.onMessage = function (topic, payload) { self._onRaw(payload); };
      var c=self.client;
      self.client.onClose = function () {
        if(self.closed || c!==self.client || !self.established)return;
        self.established=false;
        if(self.onClose)self.onClose();
        function resume(){
          if(self.closed)return;
          self._open(function(ok){
            if(self.closed)return;
            if(!ok){self.retry=setTimeout(resume,5000);return}
            self.hello();
            if(self.myReady)self.send('READY','1',self.ticket||'');
          });
        }
        self.retry=setTimeout(resume,2000);
      };
      self.client.connect(url, null, 9000, function (ok, err) {
        if(self.closed){c.close();return}
        if (!ok) { tryNext(); return; }
        self.established=true;
        self.client.subscribe(topicOf(self.code));
        setTimeout(function () { cb(true, null); }, 250);   // 等订阅生效
      });
    }
    tryNext();
  };

  Room.prototype.hello = function () {
    this.send('HELLO',this.myCode,this.myName.replaceAll('|',' '),this.isHost?'HOST':'GUEST');
  };

  Room.prototype._onRaw = function (payload) {
    if(this.closed)return;
    var bar = payload.indexOf('|');
    if (bar <= 0) return;
    var sender = payload.slice(0, bar);
    var line = payload.slice(bar + 1);
    if(sender===this.myCode)return;
    var p = line.split('|');
    if(p[0]==='HELLO'){
      if(p[1]!==sender||p[3]===(this.isHost?'HOST':'GUEST'))return;
      // 旧页面断线未发 BYE 时，允许同一房间的新页面重新加入。
      if(this.peerFound&&sender!==this.peerCode&&this.canReplacePeer?.()&&!this.peerAlive(12000)){
        this.peerFound=this.peerReady=false;
        this.peerTicket='';
      }
    }
    if(this.peerFound&&sender!==this.peerCode)return;
    this.lastPeerSeen = Date.now();

    if (p[0] === 'HELLO') {
      if (p[1] !== sender || p[1] === this.myCode) return;
      var fresh = !this.peerFound;
      this.peerCode = p[1] || '';
      this.peerName = p[2] || p[1] || '对方';
      this.peerFound = true;
      if(fresh) this.hello();
      if (fresh && this.onPeerJoin) this.onPeerJoin(this.peerName);
      return;
    }
    if(!this.peerFound)return;
    if(p[0]==='TICK')this.percent=Math.min(100,Math.max(0,Math.round(+p[1]/10)||0));
    if(!this.onLine)this.inbox.push(line);
    if (this.onLine) this.onLine(line);
  };

  // 发一条协议消息（自动带上自己的码）
  Room.prototype.send = function () {
    if (!this.client || !this.client.connected) return false;
    var parts = Array.prototype.slice.call(arguments).join('|');
    return this.client.publish(topicOf(this.code), this.myCode + '|' + parts);
  };

  // 心跳：每 2 秒一次
  Room.prototype.tick = function (percent) {
    var now = Date.now();
    if (now - this.lastTickSent < 2000) return;
    this.lastTickSent = now;
    this.send('TICK', Math.round(percent * 1000), now);
  };

  Room.prototype.peerAlive = function (timeoutMs) {
    var t = timeoutMs || this.peerTimeoutMs || 12000;
    return this.peerFound && (Date.now() - this.lastPeerSeen) < t;
  };

  Room.prototype.close = function () {
    this.closed=true;clearTimeout(this.retry);
    if (this.announceTimer) { clearInterval(this.announceTimer); this.announceTimer = 0; }
    if (this.client) {
      try { this.send('BYE'); } catch (e) {}
      this.client.close();
      this.client = null;
    }
    this.peerFound = false;
    this.peerCode = '';
    this.peerName = '';
    this.inbox = [];
  };

  global.TL = global.TL || {};
  global.TL.room = {
    Room: Room,
    newCode: newCode,
    looksLikeCode: looksLikeCode,
    topicOf: topicOf
  };
})(window);
