/* 同林 · mqtt-ws.js —— 浏览器里的 MQTT 客户端，走 WebSocket。
   和桌面版连的是同一个公共 broker、同一套 topic，所以手机能和电脑进同一间房。
   只实现需要的那点：连接、订阅、发布（QoS0）。 */
(function (global) {
  'use strict';

  function encStr(s) {
    s = s || '';
    var bytes = new TextEncoder().encode(s);
    var out = new Uint8Array(2 + bytes.length);
    out[0] = (bytes.length >> 8) & 0xFF;
    out[1] = bytes.length & 0xFF;
    out.set(bytes, 2);
    return out;
  }

  function encRemaining(len) {
    var out = [];
    do {
      var d = len % 128;
      len = Math.floor(len / 128);
      if (len > 0) d = d | 0x80;
      out.push(d);
    } while (len > 0);
    return new Uint8Array(out);
  }

  function concat(parts) {
    var n = 0, i;
    for (i = 0; i < parts.length; i++) n += parts[i].length;
    var out = new Uint8Array(n), off = 0;
    for (i = 0; i < parts.length; i++) { out.set(parts[i], off); off += parts[i].length; }
    return out;
  }

  function Client() {
    this.ws = null;
    this.connected = false;
    this.clientId = '';
    this.onMessage = null;
    this.onClose = null;
    this.pid = 1;
  }

  Client.prototype.connect = function (url, clientId, timeoutMs, done) {
    var self = this;
    self.clientId = clientId || ('tl_' + Math.random().toString(36).slice(2, 12));
    var finished = false;

    function fail(msg) {
      if (finished) return;
      finished = true;
      try { self.ws && self.ws.close(); } catch (e) {}
      done(false, msg || '连接失败');
    }

    var timer = setTimeout(function () { fail('连接超时'); }, timeoutMs || 8000);

    try {
      // 子协议必须是 mqtt，broker 才认
      self.ws = new WebSocket(url, 'mqtt');
      self.ws.binaryType = 'arraybuffer';
    } catch (e) {
      clearTimeout(timer);
      fail('浏览器不支持 WebSocket');
      return;
    }

    self.ws.onopen = function () {
      // CONNECT 报文
      var vh = concat([
        encStr('MQTT'),
        new Uint8Array([4, 0x02, 0, 60])       // 版本4、clean session、keepalive 60
      ]);
      var payload = encStr(self.clientId);
      var body = concat([vh, payload]);
      var pkt = concat([new Uint8Array([0x10]), encRemaining(body.length), body]);
      self.ws.send(pkt);
    };

    self.ws.onmessage = function (ev) {
      var buf = new Uint8Array(ev.data);
      while(buf.length){
      var parsed = parsePacket(buf);
      if (!parsed) return;
      var type = parsed.type;

      if (type === 2) {                          // CONNACK
        clearTimeout(timer);
        if (parsed.body.length >= 2 && parsed.body[1] !== 0) {
          fail('服务器拒绝连接，码 ' + parsed.body[1]);
          return;
        }
        self.connected = true;
        if (!finished) { finished = true; done(true, null); }
      } else if (type === 3) {                   // PUBLISH
        var b = parsed.body;
        var tl = (b[0] << 8) | b[1];
        var topic = new TextDecoder().decode(b.subarray(2, 2 + tl));
        var off = 2 + tl;
        var qos = (parsed.flags >> 1) & 3;
        if (qos > 0) off += 2;
        var payload = new TextDecoder().decode(b.subarray(off));
        if (self.onMessage) self.onMessage(topic, payload);
      }
      buf=buf.subarray(parsed.size);
      }
      // SUBACK / PINGRESP 不处理
    };

    self.ws.onerror = function () { fail('网络错误'); };
    self.ws.onclose = function () {
      self.connected = false;
      if (self.onClose) self.onClose();
    };
  };

  function parsePacket(buf) {
    if (buf.length < 2) return null;
    var type = buf[0] >> 4;
    var flags = buf[0] & 0x0F;
    var i = 1, mult = 1, len = 0, b;
    do {
      if (i >= buf.length) return null;
      b = buf[i++];
      len += (b & 127) * mult;
      mult *= 128;
    } while (b & 128);
    if(buf.length<i+len)return null;
    return { size:i+len, type: type, flags: flags, body: buf.subarray(i, i + len) };
  }

  Client.prototype.subscribe = function (topic) {
    if (!this.connected) return false;
    var pid = this.pid = (this.pid + 1) & 0xFFFF;
    var body = concat([
      new Uint8Array([(pid >> 8) & 0xFF, pid & 0xFF]),
      encStr(topic),
      new Uint8Array([0])
    ]);
    var pkt = concat([new Uint8Array([0x82]), encRemaining(body.length), body]);
    this.ws.send(pkt);
    return true;
  };

  Client.prototype.publish = function (topic, payload) {
    if (!this.connected) return false;
    var body = concat([encStr(topic), new TextEncoder().encode(payload || '')]);
    var pkt = concat([new Uint8Array([0x30]), encRemaining(body.length), body]);
    this.ws.send(pkt);
    return true;
  };

  Client.prototype.ping = function () {
    if (!this.connected) return;
    this.ws.send(new Uint8Array([0xC0, 0x00]));
  };

  Client.prototype.close = function () {
    this.connected = false;
    try { if (this.ws) this.ws.close(); } catch (e) {}
    this.ws = null;
  };

  global.TL = global.TL || {};
  global.TL.mqtt = {
    Client: Client,
    // 公共 broker 的 WebSocket 入口（必须 wss，https 页面不能连 ws）
    BROKERS: [
      'wss://broker.emqx.io:8084/mqtt',
      'wss://broker.hivemq.com:8884/mqtt'
    ]
  };
})(window);
