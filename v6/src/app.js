/* 同林 · app.js —— 界面与状态。逻辑判断全部委托给 engine。 */
(function () {
  'use strict';

  var E = window.TL.engine;
  var F = window.TL.forest;
  var A = window.TL.audio;

  var STORE_KEY = 'tonglin.v1';
  var baseline;
  var HOME_TREE_LIMIT = 36;

  /* ---------------- 状态 ---------------- */

  var state = load();
  baseline = JSON.parse(JSON.stringify(state));
  var draft = {
    minutes: 25,
    tag: 'study',
    species: 'oak',
    season: state.settings.season || 'summer',
    sound: 'rain'
  };
  var live = null;
  var roomApi = window.TL.room;
  var room = null;            // 联机房间；单人时为 null
  var treeCache = {};
  var toastTimer = null;

  function defaults() {
    return {
      v: 1,
      settings: {
        graceSec: E.DEFAULT_GRACE_SEC,
        peerTimeoutSec: 12,
        dailyGoalMin: 60,
        customTags: [],
        mode: 'loose',
        season: 'summer',
        volume: 0.6,
        muted: false,
        soundOn: true,
        nickname: ''
      },
      sessions: [],
      friends: []
    };
  }

  function load() {
    var d = defaults();
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return d;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return d;
      d.settings = Object.assign(d.settings, parsed.settings || {});
      d.sessions = Array.isArray(parsed.sessions) ? parsed.sessions : [];
      d.friends = Array.isArray(parsed.friends) ? parsed.friends : [];
    } catch (e) {
      return defaults();
    }
    return d;
  }

  function save() {
    try {
      // Keep changes from another tab, including explicit deletions.
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var disk = JSON.parse(raw);
        var before = new Map(baseline.sessions.map(x => [x.id, x]));
        var remote = new Map((disk.sessions || []).map(x => [x.id, x]));
        var local = new Set(state.sessions.map(x => x.id));
        state.sessions = state.sessions.filter(x => !before.has(x.id) || remote.has(x.id));
        state.sessions.forEach(function (x) {
          var old = before.get(x.id), other = remote.get(x.id);
          if (!old || !other) return;
          if (old.status === 'running' && other.status !== 'running') Object.assign(x, other);
          else if (old.treeName === x.treeName && other.treeName !== old.treeName) x.treeName = other.treeName;
        });
        remote.forEach(function (x,id) {
          if (!before.has(id) && !local.has(id)) state.sessions.push(x);
        });
        Object.keys(disk.settings || {}).forEach(function (k) {
          if (JSON.stringify(state.settings[k]) === JSON.stringify(baseline.settings[k])) state.settings[k] = disk.settings[k];
        });
        if (Array.isArray(disk.friends) && JSON.stringify(state.friends) === JSON.stringify(baseline.friends)) state.friends = disk.friends;
      }
      var data = JSON.stringify(state);
      localStorage.setItem(STORE_KEY, data);
      baseline = JSON.parse(data);
      return true;
    } catch (e) {
      toast('存不进去了：浏览器本地空间满了或被禁用');
    }
  }

  /* ---------------- DOM ---------------- */

  var el = {};
  ['statStreak', 'statToday', 'statCount', 'forestGrid', 'forestEmpty', 'forestHead', 'forestFilter',
    'btnStart', 'btnSettings', 'sheetMake', 'sheetMask', 'draftMinutes',
    'draftMinutesLabel', 'rangeMinutes', 'tagsRow', 'speciesRow', 'seasonRow', 'soundRow',
    'graceRow', 'strictRow', 'peerRow', 'customTagsRow', 'newTagName', 'btnAddTag', 'setGoal',
    'speciesPreview',
    'btnOk', 'sheetResult', 'resultStage', 'resultTitle', 'resultDesc', 'resultDetail',
    'btnAgain', 'btnShare', 'btnWeekCard', 'btnBackHome', 'focus', 'focusTime', 'focusMeta', 'focusStage', 'focusTag',
    'focusSeed', 'awayBanner', 'btnGiveUp', 'sheetSettings', 'setGrace', 'setVolume',
    'setVolumeLabel', 'setSeason', 'btnClear', 'btnCloseSettings', 'toast', 'focusMode', 'sheetStats', 'statsSummary',
    'btnTimeline', 'sheetTimeline', 'timelineList', 'timelineSummary',
    'btnTags', 'sheetTags', 'tagsList', 'tagsSummary',
    'btnAch', 'sheetAch', 'achList', 'achSummary',
    'statsCompare',
    'btnExport', 'btnImport', 'fileImport', 'btnCsv',
    'sheetText', 'txtTitle', 'txtHint', 'txtBody', 'txtCopy', 'sheetRoom',
    'btnFriends', 'sheetFriends', 'friendsList', 'friendsSummary',
    'friendCode', 'friendName', 'btnAddFriend',
    'inviteFriendsBox', 'inviteFriendsList',
    'btnAccount', 'sheetAccount', 'accSetup', 'accShow', 'accPhone', 'accNick',
    'accCode', 'accMeta', 'accCreate', 'accCopy', 'accReset']
    .forEach(function (id) { el[id] = document.getElementById(id); });

  /* ---------------- 工具 ---------------- */

  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 2600);
  }

  function treeFor(s) {
    var key = s.species + '|' + s.seed + '|' + s.season;
    if (!treeCache[key]) {
      treeCache[key] = F.buildTree(s.species, s.seed, s.season);
    }
    return treeCache[key];
  }

  var SEASON_THEME = { spring: '#eef3e4', summer: '#dfecdf', autumn: '#f6ead8', winter: '#e6edf4' };

  function applySeason() {
    var se = state.settings.season;
    document.body.setAttribute('data-season', se);
    // 主屏 App 顶部的状态栏底色跟着季节走
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && SEASON_THEME[se]) meta.setAttribute('content', SEASON_THEME[se]);
  }

  /* ---------------- 主页 ---------------- */

  // 森林筛选：null = 全部
  var curFilter = null;

  function renderForestFilter() {
    if (!el.forestFilter) return;
    var used = {};
    (state.sessions || []).forEach(function (s) { if (s.status === 'done') used[s.tag] = true; });
    var tags = E.allTags(state.settings.customTags).filter(function (t) { return used[t.id]; });

    // 筛选的标签被删了，退回全部
    if (curFilter && !used[curFilter]) curFilter = null;

    el.forestFilter.innerHTML = '';
    var opts = [{ id: null, name: '全部' }].concat(tags);
    opts.forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (curFilter === o.id ? ' on' : '');
      b.textContent = o.name;
      b.onclick = function () {
        curFilter = o.id;
        renderForestFilter();
        renderHome();
      };
      el.forestFilter.appendChild(b);
    });
  }

  function renderHome() {
    renderForestFilter();
    var sum = E.summary(state.sessions, Date.now());
    el.statStreak.textContent = sum.streak;
    el.statToday.textContent = sum.todayMin + '/' + (state.settings.dailyGoalMin || 60);
    el.statCount.textContent = sum.doneCount;

    var done = state.sessions
      .filter(function (s) {
        if (s.status !== 'done' || s.shared) return false;
        if (curFilter && s.tag !== curFilter) return false;
        return true;
      })
      .sort(function (a, b) { return (b.endedAt || 0) - (a.endedAt || 0); })
      .slice(0, HOME_TREE_LIMIT);

    el.forestGrid.innerHTML = '';

    if (!done.length) {
      el.forestEmpty.style.display = 'block';
      el.forestHead.textContent = curFilter ? '这个标签下还没有树' : '还没有树';
      return;
    }

    el.forestEmpty.style.display = 'none';
    el.forestHead.textContent = curFilter
      ? ('这个标签下 ' + done.length + ' 棵')
      : ('最近 ' + done.length + ' 棵 · 从新到旧');

    var html = [];
    for (var i = 0; i < done.length; i++) {
      var s = done[i];
      var tag = E.tagById(s.tag, state.settings.customTags);
      var title = new Date(s.endedAt || s.endsAt).toLocaleString('zh-CN', {
        month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit'
      }) + ' · ' + E.fmtMinutes(s.minutes) + ' · ' + tag.name;
      html.push('<button class="tree-cell" data-id="' + s.id + '" title="' +
        title.replace(/"/g, '&quot;') + '">' +
        (F.hasArt(s.species) ? F.imgMarkup(s.species, 1) : F.markup(treeFor(s), 1)) +
        '<span class="dot" style="background:' + tag.color + '"></span></button>');
    }
    el.forestGrid.innerHTML = html.join('');
  }

  el.forestGrid.addEventListener('click', function (ev) {
    var cell = ev.target.closest('.tree-cell');
    if (!cell) return;
    var id = cell.getAttribute('data-id');
    var s = state.sessions.filter(function (x) { return x.id === id; })[0];
    if (s) showTreeDetail(s);
  });

  /* ---------------- 开种面板 ---------------- */

  function openSheet(node) {
    node.classList.add('open');
    el.sheetMask.classList.add('open');
  }
  function closeSheet(node) {
    if(node===us && us && pairApi)hideCodes();
    node.classList.remove('open');
    el.sheetMask.classList.remove('open');
  }

  function buildChips(container, items, currentId, onPick, labelFn) {
    container.innerHTML = '';
    items.forEach(function (it) {
      var b = document.createElement('button');
      b.className = 'chip' + (it.id === currentId ? ' on' : '');
      b.textContent = labelFn ? labelFn(it) : it.name;
      b.onclick = function () {
        Array.prototype.forEach.call(container.children, function (c) { c.classList.remove('on'); });
        b.classList.add('on');
        onPick(it.id);
      };
      container.appendChild(b);
    });
  }

  var GRACE_CHOICES = [15, 30, 60, 90, 120, 300];

  function renderGraceRow() {
    if (!el.graceRow) return;
    el.graceRow.innerHTML = '';
    GRACE_CHOICES.forEach(function (sec) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (state.settings.graceSec === sec ? ' on' : '');
      b.textContent = sec + ' 秒';
      b.addEventListener('click', function () {
        state.settings.graceSec = sec;
        save();
        renderGraceRow();
      });
      el.graceRow.appendChild(b);
    });
  }

  var PEER_CHOICES = [5, 8, 12, 20, 30, 60];

  function renderPeerRow() {
    if (!el.peerRow) return;
    el.peerRow.innerHTML = '';
    PEER_CHOICES.forEach(function (sec) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (state.settings.peerTimeoutSec === sec ? ' on' : '');
      b.textContent = sec + ' 秒';
      b.addEventListener('click', function () {
        state.settings.peerTimeoutSec = sec;
        save();
        renderPeerRow();
        if (room) room.peerTimeoutMs = sec * 1000;
      });
      el.peerRow.appendChild(b);
    });
  }

  function renderStrictRow() {
    if (!el.strictRow) return;
    var opts = [
      { v: 'loose', label: '关（只记录）' },
      { v: 'strict', label: '开（超时就死）' }
    ];
    el.strictRow.innerHTML = '';
    opts.forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (state.settings.mode === o.v ? ' on' : '');
      b.textContent = o.label;
      b.addEventListener('click', function () {
        state.settings.mode = o.v;
        save();
        renderStrictRow();
      });
      el.strictRow.appendChild(b);
    });
  }

  // 标签 chips，末尾带一个「＋ 新建」：点了直接输名字，加进去并选中
  function renderTagsChips() {
    buildChips(el.tagsRow, E.allTags(state.settings.customTags), draft.tag, function (id) { draft.tag = id; });
    var add = document.createElement('button');
    add.type = 'button';
    add.className = 'chip';
    add.style.borderStyle = '1px dashed currentColor';
    add.textContent = '＋ 新建';
    add.onclick = function () {
      var nm = (prompt('新标签叫什么？（最多 8 个字）') || '').trim().slice(0, 8);
      if (!nm) return;
      var list = state.settings.customTags || (state.settings.customTags = []);
      var hit = null;
      for (var i = 0; i < list.length; i++) if (list[i].name === nm) { hit = list[i]; break; }
      var id;
      if (hit) { id = hit.id; }
      else {
        id = 'u' + Date.now().toString(36);
        list.push({ id: id, name: nm, color: TAG_COLORS[list.length % TAG_COLORS.length] });
        save();
      }
      draft.tag = id;
      renderTagsChips();
    };
    el.tagsRow.appendChild(add);
  }

  // 选树种时给个预览，别只显示名字
  function renderSpeciesPreview() {
    if (!el.speciesPreview) return;
    var id = draft.species || 'oak';
    el.speciesPreview.innerHTML = '';
    var img = document.createElement('img');
    img.className = 'species-preview-img';
    img.alt = '';
    img.src = 'src/trees/' + id + '_mature.png';
    el.speciesPreview.appendChild(img);
  }

  function openMake() {
    if(lodge){
      get('allowWrap').hidden=!pairLink||!!room||composing||!!proposal;
      get('allowLate').checked=false;
    }
    el.btnOk.textContent=room?'我已准备好 · 一起开始':'种下';
    renderGraceRow();
    renderStrictRow();
    renderPeerRow();
    draft.minutes = 25;
    draft.season = state.settings.season;
    el.rangeMinutes.value = String(draft.minutes);
    el.draftMinutes.textContent = draft.minutes;
    renderTagsChips();
    buildChips(el.speciesRow, E.SPECIES, draft.species, function (id) {
      draft.species = id;
      renderSpeciesPreview();
    });
    renderSpeciesPreview();
    buildChips(el.seasonRow, E.SEASONS, draft.season, function (id) { draft.season = id; });
    buildChips(el.soundRow, [
      { id: 'none', name: '安静' },
      { id: 'rain', name: '雨' },
      { id: 'wind', name: '风' },
      { id: 'cafe', name: '咖啡馆' }
    ], draft.sound, function (id) { draft.sound = id; });
    openSheet(el.sheetMake);
  }

  el.rangeMinutes.addEventListener('input', function () {
    draft.minutes = E.clampMinutes(el.rangeMinutes.value);
    el.draftMinutes.textContent = draft.minutes;
  });

  /* ---------------- 专注 ---------------- */

  function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    if (live && live.wakeLock) return;
    navigator.wakeLock.request('screen').then(function (lock) {
      if (live) live.wakeLock = lock;
      else lock.release().catch(function () {});
    }).catch(function () { /* 浏览器拒绝，不阻止专注 */ });
  }

  // 房主收到本局回执后再进入计时。重发沿用同一时间和种子。
  let openingRoom=false, pendingStart=null;
  function cancelStart(){
    if(!pendingStart)return;
    clearInterval(pendingStart.timer);
    pendingStart=null;
    el.btnOk.disabled=false;
    el.btnOk.textContent=room?'我已准备好 · 一起开始':'种下';
  }
  function awaitStart(plan,send,confirmed,expired){
    if(pendingStart)return;
    const wait=pendingStart={plan,confirmed};
    const deadline=Date.now()+12000;
    wait.timer=setInterval(()=>{
      if(pendingStart!==wait)return;
      if(Date.now()>=deadline){cancelStart();expired();return}
      send();
    },1000);
    send();
  }
  function confirmStart(at,seed){
    const wait=pendingStart;
    if(!wait||wait.plan.start!==at||wait.plan.seed!==seed)return;
    cancelStart();
    wait.confirmed();
  }
  function localStart(at,sent){
    if(!Number.isSafeInteger(at))return null;
    const now=Date.now();
    if(Number.isSafeInteger(sent)&&Math.abs(at-sent)<=15000){
      return Math.abs(now-sent)>2000?now+(at-sent):at;
    }
    return Math.abs(now-at)<=15000?at:null;
  }
  function startSession() {
    if(pendingStart||openingRoom)return toast('正在等待搭档确认');
    if(live)return;
    if(joining)return toast('正在连接搭档，请稍候');
    if(composing)return offer();
    if(proposal){closeSheet(el.sheetMake);openSheet(us);return toast('请先确认或取消双人邀请')}
    if(room && (!room.isHost||!room.peerReady||!room.ready()))return toast('请等对方准备就绪');
    var now = Date.now()+(room?3000:0);
    var s = E.createSession({
      minutes: draft.minutes,
      tag: draft.tag,
      species: draft.species,
      season: draft.season,
      mode: state.settings.mode,
      startedAt: now
    });
    if(lodge && !room && pairLink && get('allowLate').checked&&!get('allowWrap').hidden){
      s.door=pairApi.secret();s.space=pairLink.channel;lastOffer=0;
    }
    // 联机局记下搭档，事后看记录才知道跟谁一起种的
    if (room) {
      s.roomStart=now;
      s.pairId = room.peerCode || null;
      s.partnerName = room.peerName || null;
    }
    // 房主开局：把统一的起始时间广播出去，对方按同一个时刻算，两边才同步
    if (room && room.isHost) {
      const start=['START',now,s.minutes,s.species,s.season,s.tag,s.seed,s.mode,state.settings.graceSec,state.settings.peerTimeoutSec];
      const host=room;
      el.btnOk.disabled=true;
      el.btnOk.textContent='等待搭档进入计时…';
      const ticket=host.peerTicket||'';
      awaitStart({start:now,seed:s.seed},()=>host.send(...start,Date.now(),ticket),()=>{
        if(room===host&&!live)startLocal(s);
      },()=>{
        host.send('STOP',now,s.seed);
        closeSheet(el.sheetMake);openSheet(el.sheetRoom);
        setRoomStatus('搭档未确认，尚未开局。请双方保持页面打开，重新准备。');
        host.expiredTicket=ticket;
        if(ticket)host.send('RESET_READY',ticket);
        host.peerReady=false;paintReady();
      });
      return;
    }
    startLocal(s);
  }
  function startLocal(s){
    if (state.settings.soundOn && draft.sound !== 'none') A.play(draft.sound);
    else A.stop();
    A.ping('start');
    closeSheet(el.sheetMake);closeSheet(el.sheetRoom);
    enterFocus(s);
  }

  function enterFocus(s, isResume) {
    if(room){room.myReady=room.peerReady=false;room.percent=0;room.lastPeerSeen=Date.now()}
    var tree = treeFor({ species: s.species, seed: s.seed, season: s.season });

    el.focusTag.textContent = E.tagById(s.tag, state.settings.customTags).name;
    el.focusSeed.textContent = E.fmtMinutes(s.minutes);
    el.awayBanner.classList.remove('show');
    el.focus.classList.add('open');

    var sigEl = document.getElementById('signalRow');
    var peerEl2 = document.getElementById('focusPeer');
    if (sigEl) sigEl.style.display = room ? 'flex' : 'none';
    if (peerEl2) { peerEl2.style.display = room ? 'block' : 'none'; peerEl2.textContent = ''; }

    var mounted = F.mount(el.focusStage, tree, { progress: 0 });
    el.focusTime.textContent = E.fmtClock(s.endsAt-s.startedAt);
    live = {
      session: s,
      awayStart: null,
      wakeLock: null,
      paint: mounted.paint,
      timer: 0,
      lastSec: -1,
      finished: false
    };

    // 立刻落盘：这一局就算被刷新/关掉，下次打开也知道它中断了
    if (!isResume) {
      s.graceSec = s.graceSec || state.settings.graceSec;
      state.sessions.push(s);
      save();
    }
    applySeasonToBody(s.season);
    requestWakeLock();
    if(lodge){
      joining=null;visitor=null;showVisitor();
      get('stopVisit').hidden=!s.door;
      if(s.late)lateButtons(true);
    }
    live.timer = setInterval(loop, 250);   // 用定时器而不是 rAF：后台标签页被节流也不会停
    loop();
  }

  function applySeasonToBody(season) {
    document.body.setAttribute('data-season', season);
  }

  function loop() {
    if (!live || live.finished) return;
    var s = live.session;
    var now = Date.now();

    if(now<s.startedAt){el.focusTime.textContent='一起开始 · '+Math.ceil((s.startedAt-now)/1000);return}
    var verdict = E.judge(s, {
      now: now,
      graceSec: s.graceSec || state.settings.graceSec,
      mode: s.mode,
      awayStartedAt: live.awayStart
    });
    if (verdict === 'failed') { finishLive('failed', 'away'); return; }
    if (verdict === 'done') {
      if(room && s.pairId && !s.shared){
        if(!live.waitForResult)live.waitForResult=now;
        if(!live.lastSent || now-live.lastSent>=1000 || live.peerDone){
          room.send('END',s.roomStart||s.startedAt,s.seed);live.lastSent=now;
        }
        if(!live.peerDone){
          el.focusTime.textContent='核对中…';
          if(now-live.waitForResult>15000)finishLive('unconfirmed',null);
          return;
        }
      }
      finishLive('done', null);return;
    }

    lateTick(s,now);
    var p = E.progress(s, now);
    live.paint(p);

    // 联机局：报心跳 + 看对方还在不在
    if (room) {
      room.tick(p);
      if (room.peerFound && !room.peerAlive()) {
        // 只有学霸模式才因对方掉线判死；宽松模式照常养完，只提示
        if (s.mode === 'strict') {
          finishLive('failed', 'peer_lost');
          return;
        }
      }
      var peerEl = document.getElementById('focusPeer');
      if (peerEl) {
        var alive = room.peerAlive();
        peerEl.textContent = '● ' + room.peerName + (alive ? ' 也在 · '+(room.percent||0)+'%' : ' 正在重连');
        peerEl.className = 'focus-peer ' + (alive ? 'alive' : 'lost');
      }
    }

    var remain = E.remainingMs(s, now);
    var sec = Math.ceil(remain / 1000);
    if (sec !== live.lastSec) {
      live.lastSec = sec;
      el.focusTime.textContent = E.fmtClock(remain);
    }
  }

  function finishLive(status, reason) {
    if (!live || live.finished) return;
    live.finished = true;
    clearInterval(live.timer);

    var s = live.session;
    if (room && s.pairId && (status==='failed'||status==='abandoned') && reason !== 'peer_stop') {
      room.send('STOP', s.roomStart||s.startedAt, s.seed);
    }
    if(s.shared){
      let verdict;try{verdict=recordPair(s,status)}catch{toast('本机存储不足，请备份记录')}
      if(status==='done')status=verdict||'unconfirmed';
      room=null;
    }
    E.finish(s, status, Date.now(), reason);
    if(lodge){
      if(s.door)stopOffering(s);
      if(s.late){try{lateResult(s)}catch{toast('共同记录待同步')}}
    }

    if (live.wakeLock) { live.wakeLock.release().catch(function () {}); live.wakeLock = null; }

    var verdict = status === 'done';
    if (verdict) {
      live.paint(1);
      A.ping('done');
    } else {
      A.stop();
    }

    save();
    A.stop();
    setTimeout(function () {
      el.focus.classList.remove('open');
      live = null;
      applySeason();
      renderHome();
      showResult(s, s.status);paintReady();
    }, verdict ? 420 : 240);
  }

  function onVisibility() {
    if (!live || live.finished) return;
    var strict = live.session.mode === 'strict';

    if (document.hidden) {
      if (live.awayStart === null) {
        live.awayStart = live.session.hiddenAt = Date.now();
        save();
      }
      if (strict) {
        el.awayBanner.classList.add('show');
        el.awayBanner.textContent = '不在座了。离开超过 ' + (live.session.graceSec || state.settings.graceSec) + ' 秒这棵树就没了——现在就回来。';
      }
    } else {
      if (live.awayStart !== null) {
        var away = Math.max(0, Math.min(Date.now(), live.session.endsAt) - live.awayStart);
        live.session.awayMs = (live.session.awayMs || 0) + away;
        live.session.awayCount = (live.session.awayCount || 0) + 1;
        live.awayStart = null;
        delete live.session.hiddenAt;
        delete live.session.resumeAt;
        save();
        if (strict && away > (live.session.graceSec || state.settings.graceSec) * 1000) {
          finishLive('failed', 'away');
          return;
        }
      }
      el.awayBanner.classList.remove('show');
      requestWakeLock();
      loop();                                   // 回到前台立刻补一次判定，别等定时器
    }
  }

  document.addEventListener('visibilitychange', onVisibility);

  window.addEventListener('pagehide', function () {
    if (live && !live.finished) {
      // 不判失败：页面可能只是被系统回收，回来还要接着跑
      live.session.resumeAt = live.session.hiddenAt || Date.now();
      save();
    }
  });

  // 断网 / 恢复：说一声，别让人对着没反应的联机按钮猜
  window.addEventListener('offline', function () {
    toast('断网了：单人专注照常，联机不行');
  });
  window.addEventListener('online', function () {
    toast('网络回来了');
  });

  el.btnGiveUp.addEventListener('click', function () {
    if (!live) return;
    if (!confirm('现在放下，这棵树就不长了。确定吗？')) return;
    finishLive('abandoned', 'manual');
  });

  /* ---------------- 结果 ---------------- */

  function showResult(s, status) {
    el.resultStage.innerHTML = '';
    el.resultDetail.innerHTML = '';

    var ok = status === 'done';
    var tag = E.tagById(s.tag, state.settings.customTags);

    bindMemory(s);
    if (ok) treeImage(s.species);          // 提前把树图拉进缓存，存图时才好同步画
    if (el.btnShare) el.btnShare.style.display = ok ? 'block' : 'none';

    if (ok) {
      var tree = treeFor(s);
      var m = F.mount(el.resultStage, tree, { progress: 1 });
      m.paint(1);
      el.resultTitle.textContent = '长成了';
      el.resultDesc.textContent = '这一棵是你的第 ' + E.summary(state.sessions).doneCount + ' 棵树';
    } else {
      el.resultTitle.textContent = status === 'abandoned' ? '你把它放下了' : '这棵没长成';
      el.resultDesc.textContent = status === 'abandoned'
        ? '自己放的，不丢人。'
        : s.failReason === 'peer_stop' ? '搭档这边已经结束，这棵共同的树没长成。'
        : '离开太久，树在土里就停住了。这一局记在记录里，林子里不留坑。';
    }

    if(status==='unconfirmed'){
      el.resultTitle.textContent='等待搭档确认';
      el.resultDesc.textContent=s.shared?'两边都完成后，这棵树会自动出现在我们的森林里。':'没有收到搭档的完成确认，记录已保留，不计入长成。';
    }
    var rows = [
      ['时长', E.fmtMinutes(s.minutes)],
      ['标签', tag.name],
      ['结束时间', E.fmtHM(s.endedAt || Date.now())]
    ];
    if(s.late){
      const result=pairView?.states.get(s.late.id);
      rows.push(['中途陪伴',result==='done'?E.fmtMinutes(s.late.minutes):result==='failed'?'未共同完成':'等待搭档确认']);
    }
    if (s.partnerName) rows.splice(2, 0, ['一起种', s.partnerName]);
    if (s.awayCount) rows.push(['中途离开', s.awayCount + ' 次，共 ' + Math.round((s.awayMs || 0) / 1000) + ' 秒']);
    el.resultDetail.innerHTML = rows.map(function (r) {
      return '<div><span>' + r[0] + '</span><span>' + safeText(r[1]) + '</span></div>';
    }).join('');

    openSheet(el.sheetResult);
  }

  function safeText(value) {
    return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function bindMemory(s) {
    lastResult = s;
    var ok = s.status === 'done';
    var b = document.getElementById('nameTree');
    b.style.display = ok ? 'block' : 'none';
    if (el.btnShare) el.btnShare.style.display = ok ? 'block' : 'none';
    b.textContent = s.treeName ? '改名 · ' + s.treeName : '给树起名';
    b.onclick = function () {
      var name = prompt(s.shared?'树名会同步给搭档，并印在回忆卡上。最多 12 个字。':'树名仅保存在本地，会印在回忆卡上。最多 12 个字，留空取消命名。', s.treeName || '');
      if (name === null) return;
      if(s.shared&&pairLink?.channel!==s.pairId)return toast('请先连接对应的双人空间');
      s.treeName = Array.from(name.trim()).slice(0,12).join('');
      if(s.shared)pairLink.add('name',{tree:s.shared,text:s.treeName});
      if (save()) { showTreeDetail(s); renderTimeline(); }
    };
  }
  function showTreeDetail(s) {
    bindMemory(s);
    if (s.status === "done") treeImage(s.species);
    var tag = E.tagById(s.tag, state.settings.customTags);
    el.resultStage.innerHTML = '';
    var m = F.mount(el.resultStage, treeFor(s), { progress: 1 });
    m.paint(1);

    var sp = E.speciesById(s.species);
    el.resultTitle.textContent = s.treeName || (sp && sp.name) || s.species || '一棵树';

    var endTs = s.endedAt || s.endsAt;
    var endD = new Date(endTs);
    el.resultDesc.textContent = endD.toLocaleString('zh-CN');

    var seasonName = (E.SEASONS.filter(function (x) { return x.id === s.season; })[0] || {}).name || s.season;
    var stateText = s.status === 'done' ? '长成' : (s.status === 'unconfirmed' ? '未确认' : s.status === 'failed' ? '没长成' : '放弃');

    var rows = [
      ['时长', E.fmtMinutes(s.minutes)],
      ['标签', tag.name],
      ['季节', seasonName],
      ['结果', stateText]
    ];
    if (s.partnerName) rows.splice(2, 0, ['一起种', s.partnerName]);
    if(s.late){
      const result=pairView?.states.get(s.late.id);
      rows.push(['中途陪伴',result==='done'?E.fmtMinutes(s.late.minutes):result==='failed'?'未共同完成':'等待搭档确认']);
    }

    // 开始与结束时间
    if (s.startedAt) {
      var st = new Date(s.startedAt);
      rows.push(['开始', ('0' + st.getHours()).slice(-2) + ':' + ('0' + st.getMinutes()).slice(-2)]);
      var mins = Math.round((endTs - s.startedAt) / 60000);
      if (mins > 0) rows.push(['实际用了', mins + ' 分钟']);
    }

    // 离开记录
    var awaySec = Math.round((s.awayMs || 0) / 1000);
    if (awaySec > 0) {
      rows.push(['离开过', awaySec + ' 秒 · ' + (s.awayCount || 0) + ' 次']);
    }

    // 为什么没长成
    if (s.status === 'failed') {
      var reason = s.failReason === 'peer_stop' ? '搭档已结束' : s.failReason === 'peer_lost' ? '对方掉线了'
        : (s.failReason === 'away' ? '离开太久' : (s.failReason || '中断'));
      rows.push(['原因', reason]);
    }

    el.resultDetail.innerHTML = rows.map(function (r) {
      return '<div><span>' + r[0] + '</span><span>' + safeText(r[1]) + '</span></div>';
    }).join('');

    el.btnAgain.textContent = '再种一棵';
    openSheet(el.sheetResult);
  }

  /* ---------------- 设置 ---------------- */

  /* ---------------- 账号 ---------------- */

  function renderAccount() {
    var A2 = window.TL.account;
    if (!A2) return;
    var a = A2.load();
    if (a) {
      el.accSetup.style.display = 'none';
      el.accShow.style.display = 'block';
      el.accCode.textContent = A2.fmtCode(a.code);
      el.accMeta.textContent = a.nickname + ' · **** ' + a.phoneTail;
    } else {
      el.accSetup.style.display = 'block';
      el.accShow.style.display = 'none';
    }
  }

  if (el.btnAccount) el.btnAccount.addEventListener('click', function () {
    renderAccount();
    openSheet(el.sheetAccount);
  });

  if (el.accCreate) el.accCreate.addEventListener('click', function () {
    var A2 = window.TL.account;
    if (!A2) { toast('账号模块没加载'); return; }
    var phone = el.accPhone.value;
    if (!A2.looksLikePhone(phone)) { toast('手机号要 11 位、1 开头'); return; }
    A2.create(phone, el.accNick.value).then(function () {
      el.accPhone.value = '';
      el.accNick.value = '';
      renderAccount();
      toast('身份码生成好了，记下来');
    });
  });

  if (el.accCopy) el.accCopy.addEventListener('click', function () {
    var A2 = window.TL.account;
    var a = A2 && A2.load();
    if (!a) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(a.code).then(function () {
        toast('身份码已复制');
      }, function () {
        toast('复制失败，长按上面的码手动复制');
      });
    } else {
      toast('长按上面的码手动复制');
    }
  });

  if (el.accReset) el.accReset.addEventListener('click', function () {
    if (!confirm('换账号后，原来的身份码就找不回来了。确定？')) return;
    window.TL.account.clear();
    renderAccount();
    toast('已清空，可以重新设置');
  });

  /* ---------------- 好友 ---------------- */

  function renderFriends() {
    var A2 = window.TL.account;
    var a = A2 && A2.load();
    var list = state.friends || [];
    var me = a ? A2.fmtCode(a.code) : '';

    if (el.friendsSummary) {
      if (!list.length) el.friendsSummary.textContent = me ? ('我的码 ' + me + ' · 还没加好友') : '还没加好友';
      else el.friendsSummary.textContent = '共 ' + list.length + ' 位' + (me ? ' · 我的码 ' + me : '');
    }

    if (!el.friendsList) return;
    el.friendsList.innerHTML = '';

    if (!list.length) {
      var tip = document.createElement('div');
      tip.className = 'tl-empty';
      tip.textContent = a ? '把对方的身份码填在下面，加进来' : '先在 👤 里设个账号，再去问对方要码';
      el.friendsList.appendChild(tip);
      return;
    }

    list.forEach(function (f) {
      var row = document.createElement('div');
      row.className = 'tl-item';

      var main = document.createElement('div');
      main.className = 'tl-tag';

      var n = document.createElement('div');
      n.textContent = f.name || f.code;

      var c = document.createElement('div');
      c.style.cssText = 'font-size:12px;color:var(--ink-faint);font-variant-numeric:tabular-nums';
      c.textContent = (A2 && A2.fmtCode) ? A2.fmtCode(f.code) : f.code;

      main.appendChild(n);
      main.appendChild(c);

      var inv = document.createElement('button');
      inv.type = 'button';
      inv.className = 'chip';
      inv.style.cssText = 'font-size:12px;padding:5px 12px;flex:none';
      inv.textContent = '邀请';
      inv.setAttribute('data-invite', f.code);

      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'tl-del';
      del.textContent = '×';
      del.setAttribute('data-del', f.code);

      row.appendChild(main);
      row.appendChild(inv);
      row.appendChild(del);
      el.friendsList.appendChild(row);
    });
  }

  // 从好友列表直接开房：跳到联机面板，让用户在那里点「复制邀请链接」
  // （复制必须在点击手势里做，所以不在这里硬塞）
  function inviteFriend(code, name) {
    if (!roomApi) { toast('联机模块没加载'); return; }
    if(!reserveRoom())return;

    var rc = roomApi.newCode();
    closeSheet(el.sheetFriends);
    openSheet(el.sheetRoom);
    setRoomStatus('正在给 ' + name + ' 开房…');

    var r = makeRoom();
    r.host(rc, myIdentityCode(), myName(), function (ok) {
      openingRoom=false;
      if (!ok) {
        setRoomStatus('服务器没连上，再点一次');
        toast('房没开成');
        r.close();
        return;
      }
      room = r;
      showRoom(rc, true);
      setRoomStatus('房间开好了 · 点上面的「复制邀请链接」发给 ' + name);
      toast('房间开好了');
    });
  }

  if (el.btnFriends) el.btnFriends.addEventListener('click', function () {
    renderFriends();
    openSheet(el.sheetFriends);
  });

  if (el.friendsList) el.friendsList.addEventListener('click', function (ev) {
    var t = ev.target;

    // 点「邀请」：直接开一间房，跳到联机面板让用户点复制
    var iv = (t && t.closest) ? t.closest('[data-invite]') : null;
    if (iv) {
      var ic = iv.getAttribute('data-invite');
      var fr = (state.friends || []).filter(function (x) { return x.code === ic; })[0];
      inviteFriend(ic, fr ? (fr.name || ic) : ic);
      return;
    }

    var b = (t && t.closest) ? t.closest('.tl-del') : null;
    if (!b) return;
    var code = b.getAttribute('data-del');
    var f = (state.friends || []).filter(function (x) { return x.code === code; })[0];
    if (!f) return;
    if (!confirm('把「' + (f.name || code) + '」从好友里删掉？')) return;
    state.friends = state.friends.filter(function (x) { return x.code !== code; });
    save();
    renderFriends();
    toast('删掉了');
  });

  if (el.btnAddFriend) el.btnAddFriend.addEventListener('click', function () {
    var A2 = window.TL.account;
    if (!A2) { toast('账号模块没加载'); return; }

    var code = (el.friendCode.value || '').trim().toUpperCase().replace(/\s/g, '');
    if (!A2.looksLikeCode(code)) { toast('身份码是 8 位，只能是大写字母和数字'); return; }

    var me = A2.load();
    if (me && me.code === code) { toast('这是你自己的身份码'); return; }

    state.friends = state.friends || [];
    for (var i = 0; i < state.friends.length; i++) {
      if (state.friends[i].code === code) { toast('这个码已经在好友列表里了'); return; }
    }

    var name = (el.friendName.value || '').trim();
    state.friends.push({ code: code, name: name || code, addedAt: Date.now() });
    save();

    el.friendCode.value = '';
    el.friendName.value = '';
    renderFriends();
    toast('加好了');
  });

  // 时间历程：按天分组，新的在上
  // 标签页：每个标签的累计时长与次数，按多的在前
  // 成就：六项，判定口径和桌面版一致
  var ACH_DEFS = [
    { id: 'first', name: '第一棵',   desc: '种成 1 棵树',        need: 1,   unit: '棵',   pick: 'count' },
    { id: 'ten',   name: '十棵',     desc: '种成 10 棵树',       need: 10,  unit: '棵',   pick: 'count' },
    { id: 's3',    name: '三天不落', desc: '连续 3 天',          need: 3,   unit: '天',   pick: 'streak' },
    { id: 's7',    name: '一周不落', desc: '连续 7 天',          need: 7,   unit: '天',   pick: 'streak' },
    { id: 'h10',   name: '十小时',   desc: '累计专注 600 分钟',  need: 600, unit: '分钟', pick: 'totalMin' },
    { id: 'one',   name: '一口气',   desc: '单局坐满 60 分钟',   need: 60,  unit: '分钟', pick: 'longest' }
  ];

  /* --------- 导出：iOS 上 <a download> 常常静默失败，改走系统分享 --------- */

  function isIOS() {
    var ua = navigator.userAgent || '';
    if (/iPad|iPhone|iPod/.test(ua)) return true;
    return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  }

  function showExportPanel(title, hint, text) {
    if (!el.sheetText) return;
    el.txtTitle.textContent = title || '导出';
    el.txtHint.textContent = hint || '';
    el.txtBody.value = text || '';
    openSheet(el.sheetText);
  }

  function tryDownload(text, filename, mime) {
    try {
      var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return true;
    } catch (e) { return false; }
  }

  // 必须在点击的同步调用栈里执行，iOS 才认这是用户主动触发
  function shareFile(text, filename, mime) {
    if (!navigator.share || !navigator.canShare || typeof File !== 'function') return null;
    var f;
    try { f = new File([text], filename, { type: mime || 'text/plain;charset=utf-8' }); }
    catch (e) { return null; }
    try { if (!navigator.canShare({ files: [f] })) return null; }
    catch (e) { return null; }
    return navigator.share({ files: [f], title: filename });
  }

  var PANEL_HINT = '长按下面的内容可以全选复制，粘到备忘录或者直接发给朋友。';

  // 一段内容三种落法：系统分享 → 直接下载 → 摊在面板里复制
  function saveTextFile(text, filename, mime, panelTitle) {
    var p = null;
    try { p = shareFile(text, filename, mime); } catch (e) { p = null; }

    if (p && typeof p.then === 'function') {
      p.then(function () {
        toast('导出了：' + filename);
      }).catch(function (err) {
        if (err && err.name === 'AbortError') return;   // 自己取消的不算失败
        if (!isIOS() && tryDownload(text, filename, mime)) {
          toast('导出了：' + filename);
          return;
        }
        showExportPanel(panelTitle, '分享没成功，' + PANEL_HINT, text);
      });
      return 'share';
    }

    if (!isIOS() && tryDownload(text, filename, mime)) {
      toast('导出了：' + filename);
      return 'download';
    }

    showExportPanel(panelTitle, PANEL_HINT, text);
    return 'panel';
  }

  function copyText(text, okMsg, failMsg, fallbackEl) {
    function ok() { toast(okMsg); }
    function manual() {
      try {
        if (fallbackEl) {
          fallbackEl.focus();
          if (fallbackEl.setSelectionRange) fallbackEl.setSelectionRange(0, text.length);
          if (document.execCommand('copy')) { ok(); return; }
        }
      } catch (e) {}
      toast(failMsg);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok).catch(manual);
    } else {
      manual();
    }
  }

  if (el.txtCopy) el.txtCopy.addEventListener('click', function () {
    copyText(el.txtBody.value || '', '复制好了', '复制没成，长按文字自己全选', el.txtBody);
  });

  /* ---------------- 分享图 ---------------- */

  var SEASON_BG = {
    spring: ['#f7f6ee', '#eef3e4'],
    summer: ['#f0f7f0', '#dfecdf'],
    autumn: ['#fdf6ec', '#f6ead8'],
    winter: ['#f4f7fa', '#e6edf4']
  };

  var shareTrees = {};
  function treeImage(id) {
    var key = id || 'oak';
    if (shareTrees[key]) return shareTrees[key];
    var im = new Image();
    im.src = 'src/trees/' + key + '_mature.png';
    shareTrees[key] = im;
    return im;
  }

  function dataUrlToBlob(dataUrl) {
    var parts = dataUrl.split(',');
    var mime = parts[0].match(/:(.*?);/)[1];
    var bin = atob(parts[1]);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  function tryDownloadBlob(blob, filename) {
    try {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return true;
    } catch (e) { return false; }
  }

  // 图片版：分享 → 下载。两步都在同步栈里（toDataURL 是同步的），iOS 才认
  function saveBlobFile(blob, filename) {
    try {
      if (navigator.share && navigator.canShare && typeof File === 'function') {
        var f = new File([blob], filename, { type: blob.type });
        if (navigator.canShare({ files: [f] })) {
          navigator.share({ files: [f], title: filename }).then(function () {
            toast('存好了');
          }).catch(function (err) {
            if (err && err.name === 'AbortError') return;
            if (!isIOS() && tryDownloadBlob(blob, filename)) { toast('存好了'); return; }
            toast('没存成，再点一次试试');
          });
          return;
        }
      }
    } catch (e) {}

    if (!isIOS() && tryDownloadBlob(blob, filename)) { toast('存好了'); return; }
    toast('这个浏览器存不了图片');
  }

  // 1080×1440 的卡片：季节底色 + 树 + 时长 + 标签 + 日期
  function drawShareCard(s) {
    var W = 1080, H = 1440;
    var cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    var g = cv.getContext('2d');

    var pair = SEASON_BG[s.season] || SEASON_BG.summer;
    var lg = g.createLinearGradient(0, 0, 0, H);
    lg.addColorStop(0, pair[0]);
    lg.addColorStop(1, pair[1]);
    g.fillStyle = lg;
    g.fillRect(0, 0, W, H);

    var im = treeImage(s.species);
    if (im && im.complete && im.naturalWidth > 0) {
      var boxH = H * 0.56;
      var scale = boxH / im.naturalHeight;
      var tw = im.naturalWidth * scale, th = boxH;
      if (tw > W * 0.84) {
        scale = (W * 0.84) / im.naturalWidth;
        tw = W * 0.84;
        th = im.naturalHeight * scale;
      }
      g.drawImage(im, (W - tw) / 2, H * 0.12 + (boxH - th) / 2, tw, th);
    }

    g.textAlign = 'center';

    g.fillStyle = '#1f2a26';
    g.font = '600 128px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText(s.minutes + ' 分钟', W / 2, H * 0.755);

    var sub = (s.treeName || (E.speciesById(s.species) || {}).name || '同林') + (s.partnerName ? ' · 双人共种' : ' · 独自专注');
    g.fillStyle = '#5d6b64';
    g.font = '400 46px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText(sub, W / 2, H * 0.825, W * 0.9);

    var d = new Date(s.endedAt || Date.now());
    g.fillStyle = '#93a09a';
    g.font = '400 34px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText(d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日', W / 2, H * 0.878);

    g.fillStyle = '#3f7d5a';
    g.font = '600 38px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('同林 · 一起种一棵', W / 2, H * 0.935);

    return cv;
  }

  var lastResult = null;

  /* ---------------- 周回顾 ---------------- */

  // 本周（滚动 7 天）的回顾数据
  function weekReviewData() {
    var now = Date.now();
    var today = new Date(now);
    var todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    var DAY = 86400000;
    var from = todayStart - 6 * DAY;
    var to = todayStart + DAY;

    var done = [];
    (state.sessions || []).forEach(function (s) {
      if (s.status !== 'done') return;
      var t = s.endedAt == null ? s.endsAt : s.endedAt;
      var d = new Date(t);
      var ds = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      if (ds >= from && ds < to) done.push(s);
    });

    var total = 0, longest = 0, best = null, byTag = {};
    done.forEach(function (s) {
      total += s.minutes;
      if (s.minutes > longest) { longest = s.minutes; best = s; }
      byTag[s.tag] = (byTag[s.tag] || 0) + s.minutes;
    });

    var topTag = null;
    for (var k in byTag) {
      if (Object.prototype.hasOwnProperty.call(byTag, k)) {
        if (!topTag || byTag[k] > byTag[topTag]) topTag = k;
      }
    }

    var lastWeek = 0;
    if (window.TL.stats && window.TL.stats.weekCompare) {
      lastWeek = window.TL.stats.weekCompare(state.sessions).lastWeek;
    }

    return {
      count: done.length,
      total: total,
      longest: longest,
      best: best,
      topTag: topTag,
      lastWeek: lastWeek,
      diff: total - lastWeek
    };
  }

  // 周回顾卡：跟单棵树的卡同一套配色，布局另排
  function drawWeekCard() {
    var r = weekReviewData();
    var W = 1080, H = 1440;
    var cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    var g = cv.getContext('2d');

    var season = state.settings.season || 'summer';
    var pair = SEASON_BG[season] || SEASON_BG.summer;
    var lg = g.createLinearGradient(0, 0, 0, H);
    lg.addColorStop(0, pair[0]);
    lg.addColorStop(1, pair[1]);
    g.fillStyle = lg;
    g.fillRect(0, 0, W, H);
    g.textAlign = 'center';

    g.fillStyle = '#5d6b64';
    g.font = '400 44px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('这 一 周', W / 2, H * 0.09);

    var sp = (r.best && r.best.species) || 'oak';
    var im = treeImage(sp);
    if (im && im.complete && im.naturalWidth > 0) {
      var boxH = H * 0.48;
      var scale = boxH / im.naturalHeight;
      var tw = im.naturalWidth * scale, th = boxH;
      if (tw > W * 0.8) {
        scale = (W * 0.8) / im.naturalWidth;
        tw = W * 0.8;
        th = im.naturalHeight * scale;
      }
      g.drawImage(im, (W - tw) / 2, H * 0.15 + (boxH - th) / 2, tw, th);
    }

    g.fillStyle = '#1f2a26';
    g.font = '600 92px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText(r.count + ' 棵树 · ' + r.total + ' 分钟', W / 2, H * 0.715);

    var cmpText;
    if (r.lastWeek > 0) {
      cmpText = r.diff >= 0 ? ('比上周多 ' + r.diff + ' 分钟') : ('比上周少 ' + (-r.diff) + ' 分钟');
    } else if (r.total > 0) {
      cmpText = '上周还没种';
    } else {
      cmpText = '这周还没开始';
    }
    g.fillStyle = '#5d6b64';
    g.font = '400 46px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText(cmpText, W / 2, H * 0.775);

    var line3 = [];
    if (r.longest > 0) line3.push('最长一次 ' + r.longest + ' 分钟');
    if (r.topTag) {
      var tg = E.tagById(r.topTag, state.settings.customTags);
      line3.push('主要在做' + tg.name);
    }
    if (line3.length) {
      g.fillStyle = '#93a09a';
      g.font = '400 36px "PingFang SC","Microsoft YaHei",sans-serif';
      g.fillText(line3.join(' · '), W / 2, H * 0.835);
    }

    var endD = new Date();
    var startD = new Date(endD.getTime() - 6 * 86400000);
    g.fillStyle = '#93a09a';
    g.font = '400 32px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText((startD.getMonth() + 1) + ' 月 ' + startD.getDate() + ' 日 — ' +
      (endD.getMonth() + 1) + ' 月 ' + endD.getDate() + ' 日', W / 2, H * 0.885);

    g.fillStyle = '#3f7d5a';
    g.font = '600 38px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('同林 · 一起种一棵', W / 2, H * 0.935);

    return cv;
  }

  if (el.btnWeekCard) el.btnWeekCard.addEventListener('click', function () {
    var r = weekReviewData();
    if (!r.count) { toast('这周还没种成树，先种一棵'); return; }

    var sp = (r.best && r.best.species) || 'oak';
    var im = treeImage(sp);
    if (!im.complete || !im.naturalWidth) { toast('树还在加载，等一下再点'); return; }

    try {
      var cv = drawWeekCard();
      var blob = dataUrlToBlob(cv.toDataURL('image/png'));
      var d = new Date();
      var name = 'tonglin-week-' + d.getFullYear() +
        ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2) + '.png';
      saveBlobFile(blob, name);
    } catch (e) {
      if (typeof console !== 'undefined' && console.error) console.error('周回顾生成失败', e);
      toast('生成图片失败');
    }
  });

  if (el.btnShare) el.btnShare.addEventListener('click', function () {
    if (!lastResult) { toast('没有可存的'); return; }
    var im = treeImage(lastResult.species);
    if (!im.complete || !im.naturalWidth) { toast('树还在加载，等一下再点'); return; }
    try {
      var cv = drawShareCard(lastResult);
      var blob = dataUrlToBlob(cv.toDataURL('image/png'));
      var name = 'tonglin-' + lastResult.minutes + 'min-' +
        new Date().toISOString().slice(0, 10) + '.png';
      saveBlobFile(blob, name);
    } catch (e) {
      toast('生成图片失败');
    }
  });

  // 备份：导出为 JSON，导入时整包覆盖
  if (el.btnExport) el.btnExport.addEventListener('click', function () {
    var data = {
      app: 'tonglin',
      v: 1,
      exportedAt: Date.now(),
      sessions: state.sessions || [],
      settings: state.settings || {},
      friends: state.friends || []
    };
    var text = JSON.stringify(data, null, 2);
    var name = 'tonglin-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    saveTextFile(text, name, 'application/json', '备份内容');
  });

  // 导出 CSV：给 Excel / 表格软件用，带 BOM 免得中文乱码
  function csvCell(v) {
    var t = String(v == null ? '' : v);
    if (t.indexOf('"') >= 0 || t.indexOf(',') >= 0 || t.indexOf('\n') >= 0) {
      return '"' + t.replace(/"/g, '""') + '"';
    }
    return t;
  }

  function tsText(ms) {
    if (!ms) return '';
    var d = new Date(ms);
    function p2(n) { return ('0' + n).slice(-2); }
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) +
      ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }

  if (el.btnCsv) el.btnCsv.addEventListener('click', function () {
    var list = (state.sessions || []).slice().sort(function (a, b) {
      return (a.endedAt || a.endsAt) - (b.endedAt || b.endsAt);
    });
    if (!list.length) { toast('还没有记录'); return; }

    var head = ['开始时间', '结束时间', '时长(分钟)', '标签', '树种', '季节', '结果', '离开秒数', '离开次数'];
    var lines = [head.join(',')];
    list.forEach(function (s) {
      var endMs = s.endedAt || s.endsAt;
      var startMs = s.startedAt || (endMs - s.minutes * 60000);
      var sp = E.speciesById(s.species);
      lines.push([
        tsText(startMs),
        tsText(endMs),
        s.minutes,
        E.tagById(s.tag, state.settings.customTags).name,
        (sp && sp.name) || s.species || '',
        s.season || '',
        s.status === 'done' ? '长成' : (s.status === 'unconfirmed' ? '未确认' : s.status === 'failed' ? '没长成' : '放弃'),
        Math.round((s.awayMs || 0) / 1000),
        s.awayCount || 0
      ].map(csvCell).join(','));
    });

    var csv = '\ufeff' + lines.join('\r\n');
    var name = 'tonglin-' + new Date().toISOString().slice(0, 10) + '.csv';
    saveTextFile(csv, name, 'text/csv;charset=utf-8', 'CSV 内容（' + list.length + ' 条）');
  });

  if (el.btnImport) el.btnImport.addEventListener('click', function () {
    if (el.fileImport) el.fileImport.click();
  });

  if (el.fileImport) el.fileImport.addEventListener('change', function () {
    var f = el.fileImport.files && el.fileImport.files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      var d;
      try { d = JSON.parse(reader.result); } catch (e2) { toast('这个文件读不出来'); return; }
      if (!d || !Array.isArray(d.sessions)) { toast('不是同林的记录文件'); return; }

      var cur = state.sessions || [];
      if (!confirm('把文件里的 ' + d.sessions.length + ' 条记录并进来？\n重的不重复加，现在这 ' + cur.length + ' 条都留着。')) {
        el.fileImport.value = '';
        return;
      }

      // 按 id 去重合并：电脑导出的和手机导出的能拼到一起
      var haveId = {};
      cur.forEach(function (s) { if (s && s.id) haveId[s.id] = true; });
      var added = 0, dup = 0;
      d.sessions.forEach(function (s) {
        if (!s || !s.id) return;
        if (haveId[s.id]) { dup++; return; }
        haveId[s.id] = true;
        cur.push(s);
        added++;
      });
      state.sessions = cur;

      // 好友也按身份码并
      var fAdded = 0;
      if (Array.isArray(d.friends)) {
        state.friends = state.friends || [];
        var haveCode = {};
        state.friends.forEach(function (f) { if (f && f.code) haveCode[f.code] = true; });
        d.friends.forEach(function (f) {
          if (!f || !f.code || haveCode[f.code]) return;
          haveCode[f.code] = true;
          state.friends.push(f);
          fAdded++;
        });
      }

      save();
      renderHome();
      renderAccount();
      el.fileImport.value = '';
      toast('加了 ' + added + ' 条' + (dup ? '，跳过 ' + dup + ' 条已有的' : '') + (fAdded ? '，好友 +' + fAdded : ''));
    };
    reader.onerror = function () { toast('读文件出错'); };
    reader.readAsText(f);
  });

  function renderAchievements() {
    if (!el.achList) return;
    var done = (state.sessions || []).filter(function (s) { return s.status === 'done'; });
    var count = done.length, totalMin = 0, longest = 0;
    done.forEach(function (s) {
      totalMin += s.minutes;
      if (s.minutes > longest) longest = s.minutes;
    });
    var streak = E.computeStreak(state.sessions || [], Date.now());
    var got = { count: count, streak: streak, totalMin: totalMin, longest: longest };

    var unlocked = 0;
    var html = '';
    ACH_DEFS.forEach(function (a) {
      var have = got[a.pick] || 0;
      var ok = have >= a.need;
      if (ok) unlocked++;
      var pct = Math.min(100, Math.round(have * 100 / a.need));
      html += '<div class="ach-item' + (ok ? ' ach-on' : '') + '">' +
        '<div class="ach-head">' +
        '<span class="ach-name">' + (ok ? '★ ' : '☆ ') + a.name + '</span>' +
        '<span class="ach-val">' + Math.min(have, a.need) + ' / ' + a.need + ' ' + a.unit + '</span>' +
        '</div>' +
        '<div class="ach-desc">' + a.desc + '</div>' +
        '<div class="ach-bar"><i style="width:' + pct + '%"></i></div>' +
        '</div>';
    });
    el.achList.innerHTML = html;
    el.achSummary.textContent = '已解锁 ' + unlocked + ' / ' + ACH_DEFS.length;
  }

  if (el.btnAch) el.btnAch.addEventListener('click', function () {
    renderAchievements();
    openSheet(el.sheetAch);
  });

  function renderTagsPage() {
    if (!el.tagsList) return;
    var agg = {};
    (state.sessions || []).forEach(function (s) {
      if (s.status !== 'done') return;
      var a = agg[s.tag] || (agg[s.tag] = { min: 0, count: 0 });
      a.min += s.minutes;
      a.count += 1;
    });

    var rows = [];
    E.allTags(state.settings.customTags).forEach(function (t) {
      var a = agg[t.id];
      if (a) rows.push({ tag: t, min: a.min, count: a.count });
    });
    rows.sort(function (a, b) { return b.min - a.min; });

    if (!rows.length) {
      el.tagsList.innerHTML = '<div class="tl-empty">还没有记录</div>';
      el.tagsSummary.textContent = '—';
      return;
    }

    var total = 0;
    rows.forEach(function (r) { total += r.min; });
    el.tagsSummary.textContent = '共 ' + total + ' 分钟 · ' + rows.length + ' 个标签用过';

    var html = '';
    rows.forEach(function (r) {
      var pct = total > 0 ? Math.round(r.min * 100 / total) : 0;
      var w = total > 0 ? Math.max(2, Math.round(r.min * 100 / rows[0].min)) : 0;
      html += '<div class="tag-row">' +
        '<div class="tag-head">' +
        '<span class="tl-dot" style="background:' + r.tag.color + '"></span>' +
        '<span class="tag-name">' + r.tag.name + '</span>' +
        '<span class="tag-num">' + r.min + ' 分钟 · ' + r.count + ' 次 · ' + pct + '%</span>' +
        '</div>' +
        '<div class="tag-bar"><i style="width:' + w + '%;background:' + r.tag.color + '"></i></div>' +
        '</div>';
    });
    el.tagsList.innerHTML = html;
  }

  if (el.btnTags) el.btnTags.addEventListener('click', function () {
    renderTagsPage();
    openSheet(el.sheetTags);
  });

  var monthInput = document.getElementById('reviewMonth');
  monthInput.addEventListener('change', renderTimeline);
  document.getElementById('allMonths').onclick = function () { monthInput.value = ''; renderTimeline(); };
  el.timelineList.addEventListener('click', function (ev) {
    var id = ev.target.getAttribute('data-tree');
    var remove = ev.target.getAttribute('data-remove');
    if (remove && confirm('删除这一条专注记录？对应的树也会移除。')) {
      state.sessions = state.sessions.filter(x => String(x.id) !== remove || x.status === 'running');
      if (save()) { renderTimeline(); renderHome(); }
      return;
    }
    var item = state.sessions.find(x => String(x.id) === id);
    if (item) { closeSheet(el.sheetTimeline); showTreeDetail(item); }
  });
  function renderTimeline() {
    if (!el.timelineList) return;
    var list = (state.sessions || []).filter(function (s) { return s.status !== 'running'; });
    if (monthInput.value) list = list.filter(function (s) {
      var d = new Date(s.endedAt || s.endsAt);
      return d.getFullYear() + '-' + ('0' + (d.getMonth()+1)).slice(-2) === monthInput.value;
    });
    list.sort(function (a, b) { return (b.endedAt || b.endsAt) - (a.endedAt || a.endsAt); });

    if (!list.length) {
      el.timelineList.innerHTML = '<div class="tl-empty">还没有记录，去开一局吧</div>';
      el.timelineSummary.textContent = '—';
      return;
    }

    var totalMin = 0, daySet = {};
    list.forEach(function (s) {
      if (s.status === 'done') totalMin += s.minutes;
      var d = new Date(s.endedAt || s.endsAt);
      daySet[d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate()] = true;
    });
    el.timelineSummary.textContent = '共 ' + list.length + ' 条 · ' + Object.keys(daySet).length + ' 天 · 长成共 ' + totalMin + ' 分钟';

    var html = '', lastDay = '';
    list.forEach(function (s) {
      var d = new Date(s.endedAt || s.endsAt);
      var dk = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
      if (dk !== lastDay) {
        lastDay = dk;
        html += '<div class="tl-day">' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日</div>';
      }
      var tag = E.tagById(s.tag, state.settings.customTags);
      var ok = s.status === 'done';
      var hh = ('0' + d.getHours()).slice(-2), mm = ('0' + d.getMinutes()).slice(-2);
      var state3 = ok ? '长成' : (s.status === 'unconfirmed' ? '未确认' : s.status === 'failed' ? '没长成' : '放弃');
      html += '<div class="tl-item' + (ok ? '' : ' tl-fail') + '">' +
        '<span class="tl-time">' + hh + ':' + mm + '</span>' +
        '<span class="tl-dot" style="background:' + tag.color + '"></span>' +
        '<span class="tl-tag">' + safeText((s.treeName || tag.name) + (s.partnerName ? ' · ' + s.partnerName : '')) + '</span>' +
        '<span class="tl-min">' + E.fmtMinutes(s.minutes) + '</span>' +
        '<span class="tl-state">' + state3 + '</span>' +
        '<button class="tl-del" data-tree="' + safeText(s.id) + '" aria-label="查看详情">›</button><button class="tl-del" data-remove="' + safeText(s.id) + '" aria-label="删除记录">×</button>' +
        '</div>';
    });
    el.timelineList.innerHTML = html;
  }

  if (el.btnTimeline) el.btnTimeline.addEventListener('click', function () {
    renderTimeline();
    openSheet(el.sheetTimeline);
  });

  function renderStats() {
    var S = window.TL.stats;
    if (!S) return;

    var sum = S.summary(state.sessions);
    el.statsSummary.textContent = '最近 7 天共 ' + sum.weekTotal + ' 分钟 · 单日最高 ' + sum.bestDay + ' 分钟';

    // 顺手把周回顾要用的树图预热一下，点按钮时才来得及同步画
    var wr = weekReviewData();
    if (wr.best) treeImage(wr.best.species);

    if (el.statsCompare) {
      var cmp = S.weekCompare(state.sessions);
      if (cmp.lastWeek > 0) {
        el.statsCompare.textContent = '上周 ' + cmp.lastWeek + ' 分钟 · ' +
          (cmp.diff >= 0 ? '比它多 ' : '比它少 ') + Math.abs(cmp.diff) + ' 分钟';
      } else if (cmp.thisWeek > 0) {
        el.statsCompare.textContent = '上周还没种';
      } else {
        el.statsCompare.textContent = '';
      }
    }

    var wk = document.getElementById('statsWeek');
    if (wk && wk.getContext) {
      var a1 = S.fitCanvas(wk, 150 / 340);
      S.drawWeek(a1.ctx, a1.w, a1.h, sum.days, { accent: accentColor() });
    }

    var ht = document.getElementById('statsHeat');
    if (ht && ht.getContext) {
      var a2 = S.fitCanvas(ht, 86 / 340);
      S.drawHeat(a2.ctx, a2.w, a2.h, S.yearHeat(state.sessions), { accent: accentColor() });
    }

    var tg = document.getElementById('statsTags');
    if (tg && tg.getContext) {
      var map = S.tagBreakdown(state.sessions);
      var items = [];
      var allT = E.allTags(state.settings.customTags);
      for (var i = 0; i < allT.length; i++) {
        var t = allT[i];
        var m = map[t.id] || 0;
        if (m > 0) items.push({ name: t.name, min: m, color: t.color });
      }
      items.sort(function (a, b) { return b.min - a.min; });
      var a3 = S.fitCanvas(tg, 130 / 340);
      S.drawTags(a3.ctx, a3.w, a3.h, items);
    }
  }

  function accentColor() {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue('--accent');
      return (v || '').trim() || '#3f7d5a';
    } catch (e) { return '#3f7d5a'; }
  }

  function openSettings() {
    el.setGrace.value = String(state.settings.graceSec);
    el.setVolume.value = String(Math.round(state.settings.volume * 100));
    el.setVolumeLabel.textContent = Math.round(state.settings.volume * 100) + '%';
    el.setSeason.value = state.settings.season;
    if (el.setGoal) el.setGoal.value = String(state.settings.dailyGoalMin || 60);
    renderCustomTags();
    el.focusMode.checked = state.settings.soundOn;
    openSheet(el.sheetSettings);
  }

  el.setGrace.addEventListener('change', function () {
    state.settings.graceSec = Number(el.setGrace.value) || E.DEFAULT_GRACE_SEC;
    save();
  });
  el.setVolume.addEventListener('input', function () {
    var v = Number(el.setVolume.value) / 100;
    state.settings.volume = v;
    A.setVolume(v);
    el.setVolumeLabel.textContent = Math.round(v * 100) + '%';
  });
  el.setVolume.addEventListener('change', save);
  el.setSeason.addEventListener('change', function () {
    state.settings.season = el.setSeason.value;
    applySeason();
    save();
  });
  el.focusMode.addEventListener('change', function () {
    state.settings.soundOn = el.focusMode.checked;
    if (!el.focusMode.checked) A.stop();
    save();
  });
  el.btnClear.addEventListener('click', function () {
    if (!confirm('删掉全部记录？树会一起没，删了找不回来。')) return;
    state.sessions = [];
    save();
    renderHome();
    toast('清空了');
  });

  /* ---------------- 绑定 ---------------- */

  el.btnStart.addEventListener('click', function () {
    A.unlock();composing=false;
    if(openingRoom||pendingStart)return toast('正在等待搭档确认');
    if(proposal){openSheet(us);return}
    if(room&&(!room.isHost||!room.peerReady)){paintReady();openSheet(el.sheetRoom);return}
    openMake();
  });
  el.btnSettings.addEventListener('click', openSettings);
  el.btnOk.addEventListener('click', startSession);
  el.sheetMask.addEventListener('click', function () {
    composing=false;
    [get('cabinSheet'),us,el.sheetMake, el.sheetResult, el.sheetSettings, el.sheetStats, el.sheetAccount, el.sheetFriends, el.sheetTimeline, el.sheetTags, el.sheetAch, el.sheetText, el.sheetRoom].forEach(closeSheet);
    renderHome();
  });
  el.btnBackHome.addEventListener('click', function () {
    el.btnAgain.textContent = '再来一棵';
    closeSheet(el.sheetResult);
    renderHome();
  });
  el.btnAgain.addEventListener('click', function () {
    closeSheet(el.sheetResult);
    A.stop();
    renderHome();
    openMake();
  });
  el.btnCloseSettings.addEventListener('click', function () { closeSheet(el.sheetSettings); });

  document.querySelectorAll('.sheet [data-close]').forEach(function (b) {
    b.addEventListener('click', function () {composing=false;closeSheet(b.closest('.sheet')); });
  });

  /* ---------------- 启动 ---------------- */

  function boot() {
    applySeason();
    A.setVolume(state.settings.volume);
    // 严格模式先检查离开时间，双人局不在本地补判成功。
    var running = state.sessions.filter(function (s) { return s.status === 'running'; });
    if (running.length) {
      var nowMs = Date.now();
      var keep = null;
      for (var ri = 0; ri < running.length; ri++) {
        var rs = running[ri];
        if(rs.shared && pairApi && localStorage.getItem(pairKey))continue;
        var left = rs.hiddenAt || rs.resumeAt || null;
        var result = E.judge(rs, { now: nowMs, awayStartedAt: left, graceSec: rs.graceSec || state.settings.graceSec });
        if (result === 'failed') E.finish(rs, 'failed', Math.min(nowMs,rs.endsAt), 'away');
        else if (rs.pairId || rs.partnerName || (rs.mode === 'strict' && !left)) {
          E.finish(rs, 'unconfirmed', Math.min(nowMs,rs.endsAt));
        } else if (result === 'done') E.finish(rs, 'done', rs.endsAt);
        else if (!keep) {
          keep = rs;
          delete rs.hiddenAt;
          delete rs.resumeAt;
        } else E.finish(rs, 'unconfirmed', nowMs);
      }
      save();
      if (keep) {
        setTimeout(function () {
          el.focus.classList.add('open');
          enterFocus(keep, true);
          toast('接着上次那一局');
        }, 500);
      }
    }

    renderHome();
  }

  /* ---------------- 联机 ---------------- */

  function setRoomStatus(msg) {
    var e2 = document.getElementById('roomStatus');
    if (e2) e2.textContent = msg || "";
  }

  function myName() {
    var i2 = document.getElementById('roomName');
    var v = i2 && i2.value.trim();
    if (v) return v;
    var A2 = window.TL.account;
    var a = A2 && A2.load ? A2.load() : null;
    if (a && a.nickname) return a.nickname;
    return '我';
  }

  // 普通房间使用一次性标识，不把账号身份码发到公共频道。
  function myIdentityCode() {
    return roomApi.newCode()+roomApi.newCode();
  }

  // 邀请链接：对方点开就带着房间码进来
  function inviteUrl(code) {
    var base = location.origin + location.pathname;
    base = base.replace(/index\.html$/i, '');
    if (base.charAt(base.length - 1) !== '/') base += '/';
    return base + '?room=' + code;
  }

  // 进房成功后把 ?room= 从地址栏抹掉，免得刷新又自动进一次
  function clearRoomParam() {
    try {
      if (/[?&]room=/.test(location.search || '')) {
        history.replaceState(null, '', location.pathname || '/');
      }
    } catch (e) {}
  }

  function showRoom(code, isHost) {
    var box = document.getElementById('hostBox');
    var shown = document.getElementById('roomCodeShow');
    if (box) box.style.display = isHost ? 'block' : 'none';
    if (shown) shown.textContent = code.slice(0, 3) + ' ' + code.slice(3);
    var iu = document.getElementById('inviteUrl');
    if (iu) iu.textContent = isHost ? inviteUrl(code) : '';
    var lv = document.getElementById('btnLeaveRoom');
    if (lv) lv.style.display = 'block';

    currentRoomCode = code;paintReady();
    if (isHost) renderInviteFriends(code);
  }

  // 对方开局了：用同一个起始时刻建会话，两边计时才对得上
  function onPeerStart(p) {
    if(!room||room.isHost||p.length<9)return;
    if(live){
      if(!live.finished&&+p[1]===(live.session.roomStart||live.session.startedAt)&&+p[6]===live.session.seed)
        room.send('STARTED',p[1],p[6]);
      return;
    }
    if(!room.myReady||(p[11]&&p[11]!==room.ticket))return;
    const local=localStart(+p[1],+p[10]);
    if(local===null){setRoomStatus('开局时间不同步，请两边开启自动校时后重新准备');return}
    if(!E.SPECIES.some(x=>x.id===p[3])||!E.SEASONS.some(x=>x.id===p[4]))return;
    if(+p[9]>=1&&+p[9]<=300)room.peerTimeoutMs=+p[9]*1000;
    var at = parseInt(p[1], 10);
    if (!at || isNaN(at)) at = Date.now();
    if (state.sessions.some(x => (x.roomStart||x.startedAt) === at && x.seed === +p[6])) return;
    var mins = parseInt(p[2], 10);
    if (!mins || isNaN(mins)) mins = 25;
    var s = E.createSession({
      minutes: mins,
      tag: p[5] || 'study',
      species: p[3] || 'oak',
      season: p[4] || state.settings.season,
      seed: (function () { var v = parseInt(p[6], 10); return isNaN(v) ? null : v; })(),
      mode: /^(strict|loose)$/.test(p[7]) ? p[7] : state.settings.mode,
      startedAt: local
    });
    s.roomStart=at;
    if (room) {
      s.pairId = room.peerCode || null;
      s.partnerName = room.peerName || null;
    }
    if (+p[8]>=1 && +p[8]<=600) s.graceSec = +p[8];
    closeSheet(el.sheetRoom);
    enterFocus(s);
    room.send('STARTED',at,s.seed);
    toast('已同步，开始专注');
  }

  var TAG_COLORS = ['#5b8def', '#e0803c', '#5faa6b', '#d95c7a', '#8a8f98', '#9b6bd6', '#3fa9a0', '#c9a227'];

  function renderCustomTags() {
    if (!el.customTagsRow) return;
    el.customTagsRow.innerHTML = '';
    var list = state.settings.customTags || [];
    if (!list.length) {
      var span = document.createElement('span');
      span.style.cssText = 'font-size:12px;color:var(--ink-faint)';
      span.textContent = '还没有自己加的标签';
      el.customTagsRow.appendChild(span);
      return;
    }
    list.forEach(function (t, idx) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip on';
      b.textContent = t.name;
      b.style.background = t.color;
      b.style.color = '#fff';
      b.addEventListener('click', function () {
        if (!confirm('删掉标签「' + t.name + '」？已有的记录还会显示原来的名字。')) return;
        state.settings.customTags.splice(idx, 1);
        save();
        renderCustomTags();
      });
      el.customTagsRow.appendChild(b);
    });
  }

  if (el.btnAddTag) el.btnAddTag.addEventListener('click', function () {
    var nm = (el.newTagName.value || '').trim();
    if (!nm) { toast('先写个名字'); return; }
    var list = state.settings.customTags || (state.settings.customTags = []);
    for (var i = 0; i < list.length; i++) if (list[i].name === nm) { toast('已经有同名的了'); return; }
    list.push({ id: 'u' + Date.now().toString(36), name: nm, color: TAG_COLORS[list.length % TAG_COLORS.length] });
    el.newTagName.value = '';
    save();
    renderCustomTags();
  });

  function reserveRoom(){
    if(room||openingRoom||live||proposal||joining||pendingStart){
      toast('请先结束当前连接或邀请');return false;
    }
    openingRoom=true;
    return true;
  }
  function makeRoom() {
    var r = new roomApi.Room();
    // 掉线判死阈值跟着设置走
    r.peerTimeoutMs = (state.settings.peerTimeoutSec || 12) * 1000;
    r.onClose=()=>{
      if(room!==r)return;
      if(!live){
        r.peerReady=r.readyConfirmed=false;paintReady();
        setRoomStatus('正在重连，等待双方重新确认…');
      }
      toast('房间正在重新连接');
    };
    r.canReplacePeer=()=>room===r&&r.isHost&&!live&&!pendingStart;
    r.onPeerJoin=name=>{setRoomStatus(name+' 已进入，等搭档点准备');paintReady()};
    r.onLine = function (line) {
      var p = line.split('|');
      if(room!==r)return;
      if(p[0]==='STARTED'&&r.isHost){confirmStart(+p[1],+p[2]);return}
      if(p[0]==='TICK'&&r.isHost&&pendingStart&&!r.peerTicket){
        const plan=pendingStart.plan;
        if(Date.now()>=plan.start)confirmStart(plan.start,plan.seed);
      }
      if(p[0]==='RESET_READY'&&!live&&r.myReady&&p[1]===r.ticket){
        r.myReady=r.readyConfirmed=false;paintReady();
        setRoomStatus('开局没有同步成功，请再点一次准备');return;
      }
      if(p[0]==='READY_OK'&&r.myReady&&p[1]===r.ticket){
        r.readyConfirmed=true;paintReady();setRoomStatus('房主已收到准备，等房主开始');return;
      }
      if(p[0]==='READY'||p[0]==='UNREADY'){
        if(live||!r.isHost)return;
        if(p[0]==='READY'){
          if(p[2]&&p[2]===r.expiredTicket){r.send('RESET_READY',p[2]);return}
          r.peerTicket=p[2]||'';
          r.send('READY_OK',r.peerTicket);
        }
        if(r.peerReady===(p[0]==='READY'))return;
        r.peerReady=p[0]==='READY';paintReady();
        setRoomStatus(r.peerReady?'搭档已准备，房主可设置开局':'搭档取消了准备');
        if(r.peerReady)toast('搭档已准备');return;
      }
      if(p[0]==='BYE'){cancelStart();r.peerFound=false;r.myReady=r.peerReady=false;paintReady();setRoomStatus('搭档已离开');return}
      if (p[0] === 'SIGNAL' && p[1]) {animateSignal(p[1]);return}
      if(p[0]==='END' && room===r && live && !live.finished && +p[1]===(live.session.roomStart||live.session.startedAt) && +p[2]===live.session.seed){
        live.peerDone=true;return;
      }
      if (p[0] === 'STOP' && live && room === r && live.session.pairId &&
          +p[1] === (live.session.roomStart||live.session.startedAt) && +p[2] === live.session.seed) {
        finishLive('failed', 'peer_stop');
        return;
      }
      if (p[0] === 'START') { onPeerStart(p); return; }
    };
    return r;
  }

  var btnStats = document.getElementById('btnStats');
  if (btnStats) btnStats.addEventListener('click', function () {
    openSheet(el.sheetStats);
    renderStats();
  });

  var btnRoom = document.getElementById('btnRoom');
  if (btnRoom) btnRoom.addEventListener('click', function () {
    openSheet(document.getElementById('sheetRoom'));
  });

  var btnHost = document.getElementById('btnHost');
  if (btnHost) btnHost.addEventListener('click', function () {
    if(!reserveRoom())return;
    var code = roomApi.newCode();
    setRoomStatus('正在连接公共服务器…');
    var r = makeRoom();
    r.host(code, myIdentityCode(), myName(), function (ok) {
      openingRoom=false;
      if (!ok) { setRoomStatus('连不上公共服务器，检查网络'); r.close(); return; }
      room = r;
      showRoom(code, true);
      setRoomStatus('房间开好了，把房间码发给对方');
    });
  });

  var btnInvite = document.getElementById('btnInvite');
  if (btnInvite) btnInvite.addEventListener('click', function () {
    var iu = document.getElementById('inviteUrl');
    var url = iu ? iu.textContent : '';
    if (!url) { toast('先建一间房'); return; }
    copyText(url, '邀请链接已复制，发给对方就行', '复制没成，长按上面的链接自己选', iu);
  });

  var currentRoomCode = '';

  // 房间开好后列出好友，点谁就把邀请发给他
  function renderInviteFriends(code) {
    if (!el.inviteFriendsBox || !el.inviteFriendsList) return;
    el.inviteFriendsList.innerHTML = '';
    el.inviteFriendsBox.style.display = 'block';

    var list = state.friends || [];
    if (!list.length) {
      var tip = document.createElement('div');
      tip.className = 'sub';
      tip.style.cssText = 'margin:0;text-align:left';
      tip.textContent = '还没有好友。点右上角 👥 加一个，也可以直接复制上面的链接发出去。';
      el.inviteFriendsList.appendChild(tip);
      return;
    }

    list.forEach(function (f) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = f.name || f.code;
      b.setAttribute('data-inv', f.code);
      el.inviteFriendsList.appendChild(b);
    });
  }

  if (el.inviteFriendsList) el.inviteFriendsList.addEventListener('click', function (ev) {
    var t = ev.target;
    var b = (t && t.closest) ? t.closest('[data-inv]') : null;
    if (!b) return;
    if (!currentRoomCode) { toast('房间没了，重开一间'); return; }

    var code = b.getAttribute('data-inv');
    var fr = (state.friends || []).filter(function (x) { return x.code === code; })[0];
    var name = fr ? (fr.name || fr.code) : '你';
    var text = name + '，来一起种树：' + inviteUrl(currentRoomCode);

    // 分享必须在点击的同步栈里调，iOS 才肯弹面板
    try {
      if (navigator.share) {
        navigator.share({ title: '同林', text: text }).catch(function () {});
        return;
      }
    } catch (e) {}

    copyText(text, '邀请文案已复制，粘贴给 ' + name,
      '复制没成，手动复制上面的链接', document.getElementById('inviteUrl'));
  });

  var btnJoin = document.getElementById('btnJoin');
  if (btnJoin) btnJoin.addEventListener('click', function () {
    var inp = document.getElementById('joinCode');
    var code = (inp ? inp.value : '').trim().toUpperCase().replace(/\s/g, '');
    if (!roomApi.looksLikeCode(code)) {
      setRoomStatus('房间码是 6 位字母数字');
      toast('房间码是 6 位字母数字');
      return;
    }
    if(!reserveRoom())return;
    setRoomStatus('正在找这间房…');
    var r = makeRoom();
    r.onPeerJoin = function (name) {
      if(room===r)showRoom(code, false);
      setRoomStatus('进去了：' + name);
    };
    r.join(code, myIdentityCode(), myName(), 12000, function (ok, err) {
      openingRoom=false;
      if (!ok) {
        setRoomStatus(err || '没人应答');
        toast(err || '没人应答');
        r.close();
        return;
      }
      room = r;
      showRoom(code, false);
      setRoomStatus('进去了：' + r.peerName);
      clearRoomParam();
    });
  });

  var btnLeave = document.getElementById('btnLeaveRoom');
  if (btnLeave) btnLeave.addEventListener('click', function () {
    if (room) {
      const plan=pendingStart?.plan;
      if(plan)room.send('STOP',plan.start,plan.seed);
      cancelStart();room.close();room=null;
    }
    paintReady();el.btnStart.textContent='开始专注';
    var box = document.getElementById('hostBox');
    if (box) box.style.display = 'none';
    var lv = document.getElementById('btnLeaveRoom');
    if (lv) lv.style.display = 'none';
    setRoomStatus('已离开房间');
  });

  var sigRow = document.getElementById('signalRow');
  if (sigRow) sigRow.addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-sig]');
    if (!b) return;
    if(live?.session.late && pairLink){
      if(Date.now()-lastSignal<5000)return toast('稍等几秒再送出');
      lastSignal=Date.now();const signal=b.getAttribute('data-sig');
      pairLink.send('visitSignal',{id:live.session.late.id,signal});animateSignal(signal);toast('已发送：'+signal);return;
    }
    if(!room)return;
    if(Date.now()-lastSignal<5000)return toast('稍等几秒再送出');
    lastSignal=Date.now();room.send('SIGNAL',b.getAttribute('data-sig'));
    animateSignal(b.getAttribute('data-sig'));
    toast('已发送：' + b.getAttribute('data-sig'));
  });
  /* 双人空间。个人记录仅在明确送树或同意双人开局时分享。 */
  var pairApi=window.TL.paired, pairConfig, pairLink, pairOnline=false, pairView, proposal, composing=false;
  var get=id=>document.getElementById(id), us=get('usSheet'), lastSignal=0;
  const pairKey='tonglin.pair.v1';
  const gestures={'摸摸头':'🤲','喝口水':'🍵','想你了':'💗','加油':'✨','还在':'🌿','快到了':'🌱'};
  function animateSignal(name){
    if(!Object.hasOwn(gestures,name))return;
    const n=document.createElement('div');n.className='usFloat';n.textContent=gestures[name];
    document.body.appendChild(n);setTimeout(()=>n.remove(),2700);
    toast('搭档 · '+name);
  }
  function paintReady(){
    const b=get('usReady');
    b.hidden=!room||room.paired;
    if(b.hidden)return;
    b.textContent=room.isHost ? (room.peerReady?'搭档已准备 · 选时长开局':'等待搭档准备') : (room.myReady?(room.readyConfirmed?'已就绪 · 点此取消':'等待房主确认 · 点此取消'):'我准备好了');
    if(!live)el.btnStart.textContent=room.isHost?'设置双人专注':room.myReady?'等待房主开始':'进入房间准备';
  }
  get('usReady').onclick=function(){
    if(!room||room.paired||live)return;
    if(pendingStart)return toast('等待搭档进入计时…');
    if(room.isHost){
      if(!room.peerReady){toast('等搭档点准备');return}
      closeSheet(el.sheetRoom);openMake();return;
    }
    if(!room.ready())return toast('等待房主重新连接');
    room.myReady=!room.myReady;room.readyConfirmed=false;
    room.ticket=roomApi.newCode();
    room.send(room.myReady?'READY':'UNREADY',1,room.ticket);paintReady();
    setRoomStatus(room.myReady?'正在把准备状态发给房主…':'已取消准备');
  };
  function pairRoom(host){
    const r=makeRoom();
    Object.assign(r,{paired:true,isHost:host,peerName:'搭档',peerCode:pairLink.channel,peerFound:true,
      lastPeerSeen:Date.now(),myReady:true,peerReady:true,
      send(...args){if(live)pairLink.send('line',[...args,live.session.shared]);return true},
      close(){},ready(){return pairOnline}});
    return r;
  }
  const closedInvites=new Set();
  function clearProposal(){
    if(pendingStart?.plan.id)cancelStart();
    if(proposal){
      clearInterval(proposal.retry);
      clearTimeout(proposal.expiry);
      closedInvites.add(proposal.id);
      if(closedInvites.size>64)closedInvites.delete(closedInvites.values().next().value);
    }
    proposal=null;get('usOffer').textContent='';get('usDecline').hidden=true;
    get('usInvite').textContent='邀请对方一起专注';
    get('usInvite').disabled=false;
  }
  function setProposal(p){
    proposal=p;
    get('usOffer').textContent=(p.mine?'等搭档确认':'搭档邀请你')+' · '+p.minutes+' 分钟 · '+E.speciesById(p.species).name+' · '+(p.mode==='strict'?'严格，离开容忍 '+p.grace+' 秒':'宽松');
    get('usInvite').textContent=p.mine?'邀请已发出':'准备好了 · 一起开始';
    get('usInvite').disabled=p.mine||p.accepted;
    get('usDecline').hidden=false;get('usDecline').textContent=p.mine?'撤回邀请':'暂时不方便';
    p.retry=setInterval(()=>{
      if(proposal!==p||!pairLink||room||live)return;
      if(p.mine&&!p.received)pairLink.send('invite',p.payload);
      else if(!p.mine&&p.accepted)pairLink.send('accept',{id:p.id});
    },1800);
    p.expiry=setTimeout(()=>{if(proposal===p&&!pendingStart){clearProposal();toast('邀请已过期，可重新邀请')}},60000);
  }
  function offer(){
    composing=false;
    if(!pairOnline||room||live){toast('等你们都在线、退出其他房间后再邀请');return}
    const p={...draft,tag:'study',id:pairApi.secret(),mode:state.settings.mode,grace:state.settings.graceSec,timeout:state.settings.peerTimeoutSec};
    delete p.sound;
    pairLink.send('invite',p);setProposal({...p,mine:true,payload:p});closeSheet(el.sheetMake);openSheet(us);
  }
  function pairMessage(kind,data){
    if(!pairLink)return;
    lateMessage(kind,data);
    if(kind==='go'&&live?.session.shared===data?.id&&data?.id&&room?.paired&&!room.isHost){
      pairLink.send('started',{id:data.id,start:live.session.roomStart||live.session.startedAt,seed:live.session.seed});return;
    }
    const plan=pendingStart?.plan;
    if(plan?.id&&plan.id===proposal?.id){
      if(kind==='started'&&data?.id===plan.id){confirmStart(data.start,data.seed);return}
      if(kind==='line'&&Array.isArray(data)&&data[0]==='TICK'&&data.at(-1)===plan.id)confirmStart(plan.start,plan.seed);
    }
    if(kind==='line'){
      if(!room?.paired || !Array.isArray(data) || !live || data.pop()!==live.session.shared)return;
      const type=data[0];
      if(!['TICK','SIGNAL','STOP'].includes(type))return;
      room.lastPeerSeen=Date.now();
      if(type==='TICK')room.percent=Math.max(0,Math.min(100,Math.round(data[1]/10)));
      room.onLine(data.join('|'));return;
    }
    if(kind==='invite'&&closedInvites.has(data?.id))return;
    if(kind==='invite'&&proposal&&!proposal.mine&&proposal.id===data?.id){
      pairLink.send('received',{id:data.id});return;
    }
    if(kind==='invite' && proposal?.mine && !proposal.accepted && pairConfig.side===1)clearProposal();
    if(kind==='invite' && !openingRoom && !joining && !live && !room && !proposal && data && Number.isInteger(data.minutes) &&
        data.minutes>=1 && data.minutes<=120 && E.SPECIES.some(sp=>sp.id===data.species) &&
        E.SEASONS.some(x=>x.id===data.season)){
      if(composing){composing=false;closeSheet(el.sheetMake)}
      pairLink.send('received',{id:data.id});
      setProposal({...data,mine:false,accepted:false});openSheet(us);toast('搭档想和你一起种树');return;
    }
    if(!proposal||proposal.id!==data?.id)return;
    if(kind==='received'&&proposal.mine){proposal.received=true;return}
    if(kind==='decline'){clearProposal();toast('这次邀请已结束');return}
    if(room||live)return;
    if(kind==='accept'&&proposal.mine&&!pendingStart){
      const plan={id:proposal.id,start:Date.now()+3000,seed:crypto.getRandomValues(new Uint32Array(1))[0]};
      proposal.accepted=true;proposal.received=true;
      get('usOffer').textContent='搭档已准备，正在确认计时…';
      get('usDecline').hidden=true;
      awaitStart(plan,()=>pairLink.send('go',{...plan,sent:Date.now()}),()=>beginPaired(plan,true),()=>{
        pairLink.send('line',['STOP',plan.start,plan.seed,plan.id]);
        pairLink.send('decline',{id:plan.id});clearProposal();
        toast('未收到开局确认，请双方保持页面打开后重新邀请');
      });
    }else if(kind==='go'&&!proposal.mine&&proposal.accepted){
      const local=localStart(data.start,data.sent);
      if(local===null){get('usOffer').textContent='开局时间不同步，请开启自动校时后重新邀请';return}
      beginPaired({...data,local},false);
      pairLink.send('started',{id:data.id,start:data.start,seed:data.seed});
    }
  }
  function beginPaired(plan,host){
    const p=proposal;
    clearProposal();closeSheet(us);closeSheet(el.sheetMake);
    room=pairRoom(host);
    room.peerTimeoutMs=p.timeout*1000;
    const s=E.createSession({minutes:p.minutes,tag:'study',species:p.species,season:p.season,mode:p.mode,startedAt:plan.local||plan.start,seed:plan.seed});
    Object.assign(s,{roomStart:plan.start,shared:plan.id,pairId:pairLink.channel,partnerName:'搭档',graceSec:p.grace,peerTimeout:p.timeout});
    enterFocus(s);
  }
  function recordPair(s,status){
    if(!s.shared||!pairLink||s.pairId!==pairLink.channel)return;
    if(!pairLink.snapshot().some(e=>e.kind==='result'&&e.tree===s.shared&&e.by===pairConfig.side)){
      pairLink.add('result',{tree:s.shared,status:status==='done'?'done':'failed',minutes:s.minutes,start:s.roomStart||s.startedAt,season:s.season,species:s.species,seed:s.seed});
    }
    return pairView.states.get(s.shared);
  }
  function dateLabel(t){return new Date(t).toLocaleDateString('zh-CN')}
  function pairChanged(events){
    const view=pairView=pairApi.forest(events);
    homeUpdate(events,view);
    get('tlMembers').textContent=new Set(events.filter(e=>e.kind==='member').map(e=>e.by)).size===2?'双方已加入':'等待搭档加入';
    let dirty=false;
    state.sessions.forEach(s=>{
      if(!s.shared)return;
      if(live && !live.finished && live.session===s && view.states.get(s.shared)==='failed'){
        setTimeout(()=>{if(live?.session===s&&!live.finished)finishLive('failed','peer_stop')},0);
      }
      const result=view.states.get(s.shared);
      if(result && s.status==='unconfirmed' && result!=='unconfirmed'){
        s.status=result;dirty=true;
        if(lastResult===s && el.sheetResult.classList.contains('open'))showResult(s,result);
      }
      const tree=view.trees.find(t=>t.tree===s.shared);
      if(tree && (s.treeName||'')!==tree.name){s.treeName=tree.name;dirty=true}
    });
    if(dirty){save();renderHome()}
    if(lastResult?.late && el.sheetResult.classList.contains('open') && view.states.has(lastResult.late.id)){
      const result=view.states.get(lastResult.late.id);
      if(result!=='unconfirmed'){
        const line=Array.from(el.resultDetail.children).find(x=>x.firstElementChild?.textContent==='中途陪伴');
        if(line)line.lastElementChild.textContent=result==='done'?E.fmtMinutes(lastResult.late.minutes):'未共同完成';
      }
    }
    get('usTotals').textContent='一起专注 '+view.days+' 天　·　'+view.trees.length+' 棵树　·　'+E.fmtMinutes(view.minutes);
    const btns=get('usTrees');btns.innerHTML='';
    for(const t of view.trees.slice().reverse()){
      const b=document.createElement('button'),img=document.createElement('img');
      img.src='src/trees/'+(['oak','cherry','pine','willow'].includes(t.species)?t.species:'oak')+'_mature.png';img.alt='';
      b.append(img,document.createTextNode(t.name||dateLabel(t.start)));btns.appendChild(b);
      b.onclick=()=>{
        const s=state.sessions.find(x=>x.shared===t.tree)||{...E.createSession({minutes:t.minutes,tag:'study',species:t.species,seed:t.seed,season:t.season,startedAt:t.start}),minutes:t.minutes,endsAt:t.end||t.start+t.minutes*60000,shared:t.tree,status:'done',partnerName:'搭档',pairId:pairLink.channel,treeName:t.name,endedAt:t.end||t.start+t.minutes*60000};
        closeSheet(us);showTreeDetail(s);
      };
    }
    const letters=get('usLetters');letters.innerHTML='';
    const receipts=new Set(events.filter(e=>e.kind==='receipt').map(e=>e.ref));
    for(const e of view.notes.concat(view.gifts).sort((a,b)=>b.time-a.time)){
      const n=document.createElement('div'),caption=document.createElement('small');n.className='usLetter';
      caption.textContent=(e.by===pairConfig.side?'我'+(receipts.has(e.id)?' · 已送达':' · 等待送达'):'搭档')+'　'+new Date(e.time).toLocaleString('zh-CN');
      const gift=e.kind==='gift'?'🌱 '+e.minutes+' 分钟的'+(E.speciesById(e.species)?.name||'树')+'　':'';
      n.append(caption,document.createTextNode(gift+e.text));letters.appendChild(n);
    }
    const awards=get('usAwards');awards.innerHTML='';
    for(const [name,count,goal,unit] of view.awards){
      const n=document.createElement('span');n.textContent=(count>=goal?'✦ ':'')+name+' · '+Math.min(count,goal)+'/'+goal+unit;
      if(count>=goal)n.className='won';awards.appendChild(n);
    }
    get('usTrees').classList.toggle('bloom',view.trees.length>=1);
    const date=events.filter(e=>e.kind==='date').sort((a,b)=>b.time-a.time)[0]?.text;
    get('usDate').value=date||'';
    get('usAnniversary').textContent=date?'从 '+date+' 开始，今天是第 '+(Math.floor((Date.now()+28800000-Date.parse(date))/86400000)+1)+' 天':'';
  }
  function pairStatus(connected,online,waiting){
    pairOnline=online&&connected;
    get('usTitle').textContent=pairOnline?'● 搭档在线':'我们的森林';
    const text=(pairOnline?'可以一起专注':connected?'等搭档上线':'正在重新连接')+(waiting?' · '+waiting+' 条待同步':'');
    get('usStatus').textContent=text;
    get('usHint').textContent=text+'　·　'+(pairView?.trees.length||0)+' 棵共同的树';
  }
  async function bindPair(config,rows){
    if(!crypto.subtle)return toast('请在 HTTPS 页面使用加密配对');
    if(!/^[\w-]{32}$/.test(config.secret)||![0,1].includes(config.side))return toast('配对码格式不对');
    if(pairLink && (pendingStart||room?.paired||live))return toast('结束本局后再换配对');
    pairLink?.close();pairLink=null;pairOnline=false;clearProposal();
    pairConfig=config;
    localStorage.setItem(pairKey,JSON.stringify(config));
    get('usSetup').hidden=true;get('usBound').hidden=false;get('usTitle').textContent='正在连接…';
    hideCodes();
    get('tlCloud').textContent='正在连接云端…';
    get('tlSaved').textContent='';
    get('tlNumber').textContent='森林编号生成中';
    pairLink=await pairApi.connect(config,{cloud:text=>get('tlCloud').textContent=text,change:pairChanged,status:pairStatus,message:pairMessage,notice:toast});
    get('tlNumber').textContent='TL-'+pairLink.channel.slice(3,15);
    if(rows)pairLink.importRows(rows);
    if(lodge)state.sessions.filter(s=>s.late).forEach(lateResult);
    pairChanged(pairLink.snapshot());
    const unfinished=state.sessions.find(s=>s.status==='running'&&s.shared&&s.pairId===pairLink.channel);
    if(unfinished&&!live){
      const s=unfinished;
      const verdict=E.judge(s,{now:Date.now(),graceSec:s.graceSec,awayStartedAt:s.hiddenAt||s.resumeAt||null});
      if(verdict==='failed'||(s.mode==='strict'&&!s.hiddenAt&&!s.resumeAt)){
        E.finish(s,'unconfirmed',Date.now());save();
        if(verdict==='failed')recordPair(s,'failed');
      }else if(verdict==='done'){
        E.finish(s,'unconfirmed',s.endsAt);save();recordPair(s,'done');
      }else{
        delete s.hiddenAt;delete s.resumeAt;
        room=pairRoom(false);room.peerTimeoutMs=(s.peerTimeout||12)*1000;enterFocus(s,true);save();
      }
    }
  }
  function invitation(){return location.origin+location.pathname+'#pair='+pairConfig.secret+'.'+(1-pairConfig.side)}
  function hideCodes(){
    get('tlShare').hidden=true;get('tlURL').value='';get('tlQR').removeAttribute('src');
    get('tlShow').textContent='查看链接和二维码';get('tlShow').setAttribute('aria-expanded','false');
    get('tlPersonal').open=false;get('tlRecovery').hidden=true;get('tlRecovery').value='';
    get('tlReveal').textContent='查看恢复码';
    for(const id of ['tlPassword','tlRepeat','tlAccount','tlRestore','tlLoginPass','usCode'])get(id).value='';
  }
  async function recovery(config){
    const token='TL8.'+config.secret+'.'+config.side;
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
    return token+'.'+Array.from(hash.slice(0,4),n=>n.toString(16).padStart(2,'0')).join('');
  }
  function wireCloud(){
    get('tlRefresh').onclick=()=>pairLink?.sync();
    get('tlShow').onclick=()=>{
      const el=get('tlShare'),show=el.hidden;
      get('tlShow').textContent=show?'收起邀请':'查看链接和二维码';
      get('tlShow').setAttribute('aria-expanded',String(show));el.hidden=!show;
      if(!show){get('tlURL').value='';get('tlQR').removeAttribute('src');return}
      get('tlURL').value=invitation();
      const qr=window.qrcode(0,'M');qr.addData(invitation());qr.make();
      get('tlQR').src=qr.createDataURL(5,20);
    };
    get('tlURL').onclick=function(){this.select()};
    get('tlReveal').onclick=async function(){
      const el=get('tlRecovery');el.hidden=!el.hidden;
      el.value=el.hidden?'':await recovery(pairConfig);this.textContent=el.hidden?'查看恢复码':'隐藏恢复码';
      if(!el.hidden)el.select();
    };
    get('tlCopy').onclick=async()=>{
      const code=await recovery(pairConfig);
      try{await navigator.clipboard.writeText(code);toast('已复制自己的恢复码，请私密保存')}
      catch{prompt('复制自己的恢复码，不要发给对方',code)}
    };
    get('tlRestoreGo').onclick=async()=>{
      const code=get('tlRestore').value.trim(),parts=code.split('.');
      const cfg={secret:parts[1],side:Number(parts[2])};
      if(!/^[A-Za-z0-9_-]{32}$/.test(cfg.secret)||![0,1].includes(cfg.side)||code!==await recovery(cfg))return toast('恢复码校验失败，请复制完整内容');
      await bindPair(cfg);toast('已恢复身份，正在拉取共同记录');
    };
    for(const create of [true,false]){
      const button=get(create?'tlRegister':'tlLogin');
      button.onclick=async()=>{
        const user=get(create?'tlAccount':'tlLoginName'),pw=get(create?'tlPassword':'tlLoginPass');
        if(create&&pw.value!==get('tlRepeat').value)return toast('两次密码不一致');
        button.disabled=true;
        try{
          const cfg=await window.TL.cloud.account(user.value,pw.value,create?pairConfig:null);
          if(create){
            get('tlSaved').textContent='已保存登录方式，请记住账号和密码。';pairLink?.sync();
          }else await bindPair(cfg);
          pw.value='';get('tlRepeat').value='';toast(create?'已设置森林登录方式':'登录成功，正在恢复');
        }catch(e){toast(e.message||'连接失败，请重试')}
        finally{button.disabled=false}
      };
    }
  }
  function shareLink(){
    const link=invitation();
    if(navigator.clipboard?.writeText)navigator.clipboard.writeText(link).then(()=>toast('已复制，只发给搭档'),()=>prompt('复制给搭档',link));
    else prompt('复制给搭档',link);
  }
  function setupPair(){
    if(!pairApi)return;
    wireCloud();
    get('usOpen').onclick=()=>{openSheet(us);pairLink?.resume()};
    get('usClose').onclick=()=>closeSheet(us);
    get('usCreate').onclick=()=>{const cfg={secret:pairApi.secret(),side:0};bindPair(cfg);shareLink()};
    get('usLink').onclick=shareLink;
    get('usBind').onclick=()=>{
      const match=get('usCode').value.trim().match(/(?:^|#pair=)([\w-]{32})(?:\.([01]))?$/);
      if(!match)return toast('请粘贴完整配对链接');
      bindPair({secret:match[1],side:+(match[2]||1)});
    };
    get('usUnlink').onclick=()=>{
      if(live||pendingStart||room?.paired)return;
      if(!confirm('解除本机连接？请先备份。对方已有的记录和密钥仍然有效。'))return;
      hideCodes();pairLink?.close();pairLink=null;pairConfig=null;pairOnline=false;localStorage.removeItem(pairKey);clearProposal();
      if(lodge){visitor=joining=pairView=null;homeUpdate();showVisitor()}
      get('usCode').value='';get('usSetup').hidden=false;get('usBound').hidden=true;get('usHint').textContent='点击配对';
    };
    get('usBackup').onclick=()=>{
      const data=JSON.stringify({version:7,config:pairConfig,rows:pairLink.snapshot()});
      if(!isIOS()&&tryDownload(data,'tonglin-pair.json','application/json'))return toast('请妥善保管双人备份');
      const result=shareFile(data,'tonglin-pair.json','application/json');
      if(result)result.catch(()=>toast('未保存备份'));
      else toast('当前浏览器无法下载，请使用系统浏览器');
    };
    get('usImport').onchange=async function(){
      try{
        const backup=JSON.parse(await this.files[0].text());
        if(backup.version!==7||!Array.isArray(backup.rows))throw Error();
        if(confirm('恢复自己的配对和共同记录？当前连接将关闭。'))await bindPair(backup.config,backup.rows);
      }catch{toast('无法读取双人备份')}finally{this.value=''}
    };
    get('usDate').onchange=function(){
      if(this.value&&Date.parse(this.value)>Date.now()+28800000){this.value='';return toast('请选择今天或更早的日期')}
      pairLink.add('date',{text:this.value});
    };
    for(const id of ['usNote','usGift'])get(id).onclick=()=>{
      const text=get('usText').value.trim();
      if(id==='usNote'&&!text)return toast('写点想说的话吧');
      const tree=state.sessions.slice().reverse().find(s=>s.status==='done'&&!s.pairId&&!s.partnerName);
      if(id==='usGift'){
        if(!tree)return toast('先独自种成一棵树吧');
        if(!confirm('把最近一次单人专注的 '+tree.minutes+' 分钟小树和留言送给对方？'))return;
        pairLink.add('gift',{minutes:tree.minutes,species:tree.species,text});
      }else pairLink.add('note',{text});
      get('usText').value='';toast('已保存在本机，等待搭档接收');
    };
    get('usInvite').onclick=()=>{
      if(openingRoom||room||live)return toast('请先离开当前房间或结束专注');
      if(!pairOnline)return toast('等搭档上线，或者先留张便签');
      A.unlock();
      if(proposal&&!proposal.mine){
        proposal.accepted=true;get('usInvite').disabled=true;
        get('usOffer').textContent='已就绪，正在自动同步…';pairLink.send('accept',{id:proposal.id});return;
      }
      composing=true;closeSheet(us);openMake();el.btnOk.textContent='发送邀请 · 我已准备好';
    };
    get('usDecline').onclick=()=>{if(proposal)pairLink.send('decline',{id:proposal.id});clearProposal()};
    window.addEventListener('online',()=>pairLink?.resume());
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)pairLink?.resume()});
    const hash=location.hash||'', incoming=hash.match(/^#pair=([\w-]{32})\.([01])$/);
    let old;try{old=JSON.parse(localStorage.getItem(pairKey)||'null')}catch{toast('无法读取本机配对记录')}
    if(incoming){
      history.replaceState(null,'',location.pathname+location.search);
      openSheet(us);
      if(!old){get('usCode').value=hash;return}
      if(old.secret!==incoming[1])toast('本机已有配对，需先解除才能更换');
    }
    if(old)bindPair(old).catch(()=>toast('无法恢复配对，请查看双人备份'));
    if(hash==='#us')openSheet(us);
    window.addEventListener('hashchange',()=>{
      if(location.hash==='#us')openSheet(us);
      if(/^#pair=[A-Za-z0-9_-]{32}[.][01]$/.test(location.hash)){
        if(!pairConfig)get('usCode').value=location.hash;
        else toast('本机已配对，请核对森林编号');
        history.replaceState(null,'',location.pathname+location.search);openSheet(us);
      }
    });
  }

  // 中途陪伴保留两个独立的个人计时，只有共同的时间段参与双人结算。
  const lodge=window.TL.lodge;
  let homeModel,visitor=null,joining=null,visitSeen=0,lastOffer=0,latePing=0,peerPing=0,peerPart=0;
  function homeUpdate(events=[],view={minutes:0,trees:[]}){
    if(!lodge)return;
    const m=homeModel=lodge.model(events,view,Date.now());
    const paired=!!pairConfig;
    get('monthLabel').textContent=Number(m.period.slice(5))+' 月共同目标';
    get('goalText').textContent=!paired?'配对后设置 ›':(m.minutes>=m.goal?'已达成 · ':'')+m.minutes+' / '+m.goal+' 分钟';
    get('goalBar').max=m.goal;get('goalBar').value=m.minutes;
    get('cabinHours').textContent='一起专注了 '+E.fmtMinutes(m.total);
    if(document.activeElement!==get('goalInput'))get('goalInput').value=m.goal;
    get('goalNote').textContent=paired?(m.minutes>=m.goal?'本月目标达成，继续一起种树吧。':'还差 '+E.fmtMinutes(m.goal-m.minutes)+' · 两个人都能调整目标。'):'配对后就能共同布置小屋和设置目标。';
    get('goalInput').disabled=!paired;
    get('goalForm').querySelector('button').disabled=!paired;
    const list=get('decorList');list.innerHTML='';
    for(const item of m.items){
      const b=document.createElement('button'),caption=document.createElement('small');
      b.type='button';b.textContent=item.label;
      caption.textContent=!item.available?'再专注 '+E.fmtMinutes(item.cost-m.total):item.on?'已布置 ✓':'点击布置';
      b.appendChild(caption);b.disabled=!paired||!item.available;
      b.setAttribute('aria-pressed',String(item.on));
      b.onclick=()=>{if(pairLink)pairLink.add('decor',{item:item.key,on:!item.on})};
      list.appendChild(b);
      if(item.key==='roof')get('vista').style.setProperty('--tile',item.on?'#bd6244':'#45626b');
      else get('vista').querySelector('[data-decor="'+item.key+'"]').classList.toggle('off',!item.on);
    }
    // 复用同一幅小屋，避免预览重复使用渐变和图形 ID。
    get('cabinPreview').innerHTML=get('vista').innerHTML.replace(/id="/g,'id="prev-').replace(/url\(#/g,'url(#prev-').replace(/href="#/g,'href="#prev-');
    get('cabinPreview').style.setProperty('--tile',get('vista').style.getPropertyValue('--tile'));
  }
  function showVisitor(){
    const now=Date.now();
    if(visitor&&(now-visitSeen>14000||visitor.end-now<60000))visitor=null;
    const visible=!!visitor&&pairOnline&&!live&&!room&&!proposal&&!composing;
    get('visitor').hidden=get('visitInside').hidden=!visible;
    if(!visible)return;
    get('visitTime').textContent='搭档已专注 '+Math.max(0,Math.floor((now-visitor.start)/60000))+' 分钟 · '+E.fmtHM(visitor.end)+' 结束';
    get('visitJoin').disabled=!!joining;
    get('visitJoin').textContent=joining?'连接中…':'加入陪伴 · 还剩 '+Math.floor((visitor.end-now)/60000)+' 分钟';
  }
  function lateButtons(visible){
    get('stopVisit').hidden=true;
    get('signalRow').style.display=visible?'flex':'none';
    get('focusPeer').style.display=visible?'block':'none';
  }
  function stopOffering(s){
    if(s.door&&pairLink)pairLink.send('doorClosed',{id:s.door});
    delete s.door;get('stopVisit').hidden=true;save();
  }
  function lateTick(s,now){
    if(!lodge||!pairLink||s.space!==pairLink.channel)return;
    if(s.door && !s.late){
      get('stopVisit').hidden=false;
      if(s.endsAt-now<60000){stopOffering(s);return}
      if(now-lastOffer>=3000){
        lastOffer=now;pairLink.send('door',{id:s.door,start:s.startedAt,end:s.endsAt});
      }
    }
    if(s.late&&now-latePing>=2000){
      latePing=now;
      pairLink.send('visitPulse',{id:s.late.id,part:Math.floor(100*E.progress(s,now))});
      get('focusPeer').textContent=s.leftEarly?'搭档已结束 · 你可以继续':now-peerPing>14000?'搭档暂时离线 · 你可以继续':'一起专注中 · 搭档 '+peerPart+'%';
    }
  }
  function lateMessage(kind,d){
    if(!lodge||!d||typeof d.id!=='string')return;
    const now=Date.now(),s=live&&!live.finished?live.session:null;
    if(kind==='door'&&!s&&!room&&/^[\w-]{32}$/.test(d.id)&&Number.isSafeInteger(d.start)&&Number.isSafeInteger(d.end)&&d.start<=now+5000&&d.end-now>=60000&&d.end-d.start<=7200000){
      visitor=d;visitSeen=now;showVisitor();
    }
    if(kind==='doorClosed'&&visitor?.id===d.id){visitor=null;showVisitor()}
    if(kind==='cheer'&&s?.door===d.id)animateSignal('加油');
    if(kind==='visitAsk'&&s && !s.late && s.door===d.id && s.space===pairLink.channel && s.endsAt-now>=60000){
      const start=now;
      const late={id:d.id,start,end:s.endsAt,minutes:Math.floor((s.endsAt-start)/60000),season:s.season,species:s.species,seed:s.seed};
      s.late=late;delete s.door;save();lateButtons(true);peerPing=now;peerPart=0;
      pairLink.send('visitStart',late);toast('搭档来陪你啦');
    }else if(kind==='visitAsk'&&s?.late?.id===d.id&&now-s.late.start<10000){
      pairLink.send('visitStart',s.late);
    }
    if(kind==='visitStart'&&joining===d.id&&!room&&!live&&Math.abs(now-d.start)<12000&&d.end>now&&d.end-d.start<=7200000&&d.minutes===Math.floor((d.end-d.start)/60000)&&d.minutes>=1&&E.SPECIES.some(x=>x.id===d.species)&&E.SEASONS.some(x=>x.id===d.season)){
      visitor=null;joining=null;showVisitor();peerPing=now;peerPart=0;
      const guest=E.createSession({startedAt:d.start,minutes:d.minutes,tag:'study',species:d.species,season:d.season,seed:d.seed,mode:state.settings.mode});
      Object.assign(guest,{minutes:d.minutes,endsAt:d.end,late:d,space:pairLink.channel});
      enterFocus(guest);lateButtons(true);toast('已加入，和搭档一起结束');
    }
    if(s?.late?.id===d.id){
      if(kind==='visitPulse'){peerPing=now;peerPart=Math.max(0,Math.min(100,+d.part||0))}
      if(kind==='visitSignal')animateSignal(d.signal);
      if(kind==='visitLeft'){s.leftEarly=true;toast('搭档已结束，你的计时继续')}
    }
  }
  function lateResult(s){
    const d=s.late;
    if(!d||s.status==='running'||!pairLink||s.space!==pairLink.channel)return;
    if(pairLink.snapshot().some(e=>e.kind==='result'&&e.tree===d.id&&e.by===pairConfig.side))return;
    const status=s.status==='done'?'done':'failed';
    if(status==='failed')pairLink.send('visitLeft',{id:d.id});
    pairLink.add('result',{tree:d.id,status,minutes:d.minutes,start:d.start,end:d.end,species:d.species,season:d.season,seed:d.seed});
  }
  function setupLodge(){
    if(!lodge)return;
    const icons={
      btnAch:'M7 4H17V10A5 5 0 0 1 7 10ZM7 6H3Q3 13 8 12M17 6H21Q21 13 16 12M12 15V20M8 20H16',
      btnTags:'M3 4H12L21 13 13 21 3 11ZM8 8H8.1',
      btnTimeline:'M4 8A9 9 0 1 1 4 16M4 3V8H9M12 7V12L16 14',
      btnFriends:'M15 19V17C15 12 3 12 3 17V19M12 8A3 3 0 1 1 6 8 3 3 0 1 1 12 8M16 5Q21 8 16 11M17 14Q22 15 21 19',
      btnAccount:'M16 8A4 4 0 1 1 8 8 4 4 0 1 1 16 8M5 20C5 12 19 12 19 20',
      btnSettings:'M3 7H7M11 7H21M3 17H13M17 17H21M11 7A2 2 0 1 1 7 7 2 2 0 1 1 11 7M17 17A2 2 0 1 1 13 17 2 2 0 1 1 17 17'
    };
    Object.entries(icons).forEach(([id,path])=>{
      const b=get(id);b.title=b.getAttribute('aria-label');b.innerHTML='<svg viewBox="0 0 24 24" width="21" height="21" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+path+'"/></svg>';
    });
    get('vista').innerHTML=lodge.landscape();homeUpdate();
    get('furnish').onclick=get('monthCard').onclick=()=>{
      homeUpdate(pairLink?.snapshot(),pairView||undefined);get('pairFromCabin').hidden=!!pairLink;openSheet(get('cabinSheet'));
    };
    get('pairFromCabin').onclick=()=>{closeSheet(get('cabinSheet'));openSheet(us)};
    get('cabinClose').onclick=()=>closeSheet(get('cabinSheet'));
    get('goalForm').onsubmit=e=>{
      e.preventDefault();const minutes=Number(get('goalInput').value);
      if(!Number.isInteger(minutes)||minutes<1||minutes>44640||!pairLink)return toast('请输入有效的整分钟数');
      pairLink.add('goal',{minutes,month:lodge.month(Date.now())});toast('目标已保存');
    };
    get('stopVisit').onclick=()=>{if(live)stopOffering(live.session)};
    get('backToVisit').onclick=()=>{closeSheet(us);get('visitor').scrollIntoView({block:'center'})};
    get('visitCheer').onclick=()=>{
      if(!visitor||!pairLink)return;
      if(Date.now()-lastSignal<5000)return toast('稍后再送出');
      lastSignal=Date.now();pairLink.send('cheer',{id:visitor.id});toast('已送出加油');
    };
    get('visitJoin').onclick=()=>{
      if(!pairLink||!visitor||live||room||openingRoom||joining||proposal)return;
      A.unlock();joining=visitor.id;showVisitor();
      const id=joining;
      const ask=()=>{if(joining===id&&pairLink)pairLink.send('visitAsk',{id})};
      ask();setTimeout(ask,2600);
      setTimeout(()=>{if(joining===id){joining=null;showVisitor();toast('没有收到回应，请重试')}},9000);
    };
    setInterval(()=>{
      showVisitor();
      if(homeModel.period!==lodge.month(Date.now()))homeUpdate(pairLink?.snapshot(),pairView||undefined);
    },1000);
  }

  setupLodge();boot();setupPair();

  // 邀请链接：?room=ABC123 打开就自动填码进房
  (function autoJoinFromLink() {
    var code = '';
    try {
      var m = /[?&]room=([A-Za-z0-9]{6})/.exec(location.search || '');
      if (!m) return;
      code = m[1].toUpperCase();
    } catch (e) { return; }

    if (live || room) return;                    // 正在专注或已在房里就别乱来
    if (!roomApi || !roomApi.looksLikeCode(code)) return;

    var inp = document.getElementById('joinCode');
    if (inp) inp.value = code;
    openSheet(document.getElementById('sheetRoom'));
    setRoomStatus('从邀请链接进来的，正在进房…');

    setTimeout(function () {
      var bj = document.getElementById('btnJoin');
      if (bj&&!openingRoom&&!room) bj.click();
    }, 400);
  })();
})();


