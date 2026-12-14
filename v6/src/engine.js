/* 同林 · engine.js —— 纯逻辑层：不含 DOM，可直接搬到 Node / Durable Object 里跑。
   浏览器下挂到 window.TL.engine；Node 下 module.exports。 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof root !== 'undefined' && root) {
    root.TL = root.TL || {};
    root.TL.engine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ---------------- 常量 ---------------- */

  var MIN_MINUTES = 5;
  var MAX_MINUTES = 120;
  var STEP_MINUTES = 5;
  var PRESET_MINUTES = [15, 25, 45, 60, 90];

  var TAGS = [
    { id: 'study', name: '学习', color: '#5b8def' },
    { id: 'work',  name: '工作', color: '#e0803c' },
    { id: 'read',  name: '阅读', color: '#5faa6b' },
    { id: 'move',  name: '运动', color: '#d95c7a' },
    { id: 'other', name: '其他', color: '#8a8f98' }
  ];

  var SPECIES = [
    { id: 'oak',    name: '阔叶树' },
    { id: 'pine',   name: '针叶树' },
    { id: 'cherry', name: '花树' },
    { id: 'willow', name: '垂柳' }
  ];

  var SEASONS = [
    { id: 'spring', name: '春' },
    { id: 'summer', name: '夏' },
    { id: 'autumn', name: '秋' },
    { id: 'winter', name: '冬' }
  ];

  var DEFAULT_GRACE_SEC = 60;

  /* ---------------- 确定性随机 ---------------- */

  function hashString(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  // mulberry32：同一种子永远长出同一棵树
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeSeed() {
    return (Math.random() * 4294967296) >>> 0;
  }

  /* ---------------- 时间与日期 ---------------- */

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  // 本地时区的日键 YYYY-MM-DD
  function dayKey(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function dayStart(ts) {
    var d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function addDays(ts, n) {
    var d = new Date(ts);
    d.setDate(d.getDate() + n);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function daysBetween(aTs, bTs) {
    return Math.round((dayStart(bTs) - dayStart(aTs)) / 86400000);
  }

  function fmtClock(ms) {
    var total = Math.max(0, Math.round(ms / 1000));
    var m = Math.floor(total / 60);
    var s = total % 60;
    return pad2(m) + ':' + pad2(s);
  }

  function fmtMinutes(min) {
    var m = Math.round(min);
    if (m < 60) return m + ' 分钟';
    var h = Math.floor(m / 60);
    var rest = m % 60;
    return rest ? h + ' 小时 ' + rest + ' 分' : h + ' 小时';
  }

  function fmtHM(ts) {
    var d = new Date(ts);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /* ---------------- 会话 ---------------- */

  function clampMinutes(n) {
    n = Math.round(Number(n) || 0);
    if (n < MIN_MINUTES) n = MIN_MINUTES;
    if (n > MAX_MINUTES) n = MAX_MINUTES;
    return n;
  }

  function createSession(opts) {
    opts = opts || {};
    var minutes = clampMinutes(opts.minutes || 25);
    var startedAt = opts.startedAt == null ? Date.now() : opts.startedAt;
    var species = opts.species || 'oak';
    var seed = opts.seed == null ? makeSeed() : (opts.seed >>> 0);
    return {
      id: 's' + startedAt.toString(36) + '-' + (seed % 100000).toString(36),
      startedAt: startedAt,
      endsAt: startedAt + minutes * 60000,
      endedAt: null,
      minutes: minutes,
      tag: opts.tag || 'study',
      species: species,
      season: opts.season || 'summer',
      seed: seed,
      status: 'running',       // running | done | failed | abandoned
      failReason: null,
      mode: opts.mode === 'loose' ? 'loose' : 'strict',   // strict=离开即弃；loose=切窗口不算
      awayMs: 0,               // 累计离席时长（统计用）
      awayCount: 0,            // 离席次数（统计用）
      pairId: null,            // 联机阶段：搭档 id
      partnerName: null
    };
  }

  function elapsedMs(s, now) {
    return Math.max(0, (now == null ? Date.now() : now) - s.startedAt);
  }

  function remainingMs(s, now) {
    return Math.max(0, s.endsAt - (now == null ? Date.now() : now));
  }

  function progress(s, now) {
    var total = s.endsAt - s.startedAt || s.minutes * 60000;
    if (total <= 0) return 1;
    var p = elapsedMs(s, now) / total;
    return p < 0 ? 0 : p > 1 ? 1 : p;
  }

  /* 判定：先看有没有连续离席超过容忍，再看时间是否到点。
     离开中跨过终点也算失败——时间不等人。
     mode=loose 时不管离席，只看时间：这是给"在电脑上干活"准备的，
     因为浏览器分不清"切去写作业"和"切去看视频"。 */
  function judge(s, opts) {
    opts = opts || {};
    var now = opts.now == null ? Date.now() : opts.now;
    var graceMs = (opts.graceSec == null ? DEFAULT_GRACE_SEC : opts.graceSec) * 1000;
    var awayStartedAt = opts.awayStartedAt === undefined ? null : opts.awayStartedAt;
    var mode = opts.mode || s.mode || 'strict';

    if (s.status !== 'running') return s.status;
    if (mode === 'strict' && awayStartedAt !== null && awayStartedAt !== undefined) {
      if (Math.min(now, s.endsAt) - awayStartedAt > graceMs) return 'failed';
    }
    if (now >= s.endsAt) return 'done';
    return 'running';
  }

  function finish(s, status, now, failReason) {
    var t = now == null ? Date.now() : now;
    s.status = status;
    s.endedAt = t;
    if (status === 'failed' || status === 'abandoned') {
      s.failReason = failReason || (status === 'abandoned' ? 'manual' : 'away');
    }
    return s;
  }

  /* ---------------- 统计 ---------------- */

  function isDone(s) { return s && s.status === 'done'; }

  function doneSessions(sessions) {
    return (sessions || []).filter(isDone);
  }

  // 连续天数：今天有 → 从今天往前数；今天没有但昨天有 → 从昨天往前数（不因今天还没种而断）
  function computeStreak(sessions, refTs) {
    var ref = refTs == null ? Date.now() : refTs;
    var set = {};
    doneSessions(sessions).forEach(function (s) {
      var k = dayKey(s.endedAt == null ? s.endsAt : s.endedAt);
      set[k] = true;
    });
    var cursor = dayStart(ref);
    if (!set[dayKey(cursor)]) {
      cursor = addDays(cursor, -1);
      if (!set[dayKey(cursor)]) return 0;
    }
    var streak = 0;
    while (set[dayKey(cursor)]) {
      streak++;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  function summary(sessions, refTs) {
    var ref = refTs == null ? Date.now() : refTs;
    var today = dayKey(ref);
    var out = {
      todayMin: 0, todayCount: 0,
      totalMin: 0, doneCount: 0,
      failedCount: 0,
      streak: computeStreak(sessions, ref)
    };
    (sessions || []).forEach(function (s) {
      if (s.status === 'failed' || s.status === 'abandoned') {
        out.failedCount++;
        return;
      }
      if (s.status !== 'done') return;
      out.totalMin += s.minutes;
      out.doneCount++;
      if (dayKey(s.endedAt == null ? s.endsAt : s.endedAt) === today) {
        out.todayMin += s.minutes;
        out.todayCount++;
      }
    });
    return out;
  }

  // 内置 + 自定义，顺序：内置在前，自定义追加
  function allTags(custom) {
    var out = TAGS.slice();
    if (custom) {
      for (var i = 0; i < custom.length; i++) {
        var t = custom[i];
        if (!t || !t.id || !t.name) continue;
        var dup = false;
        for (var k = 0; k < out.length; k++) if (out[k].id === t.id) { dup = true; break; }
        if (!dup) out.push({ id: t.id, name: t.name, color: t.color || '#5b8def' });
      }
    }
    return out;
  }

  function tagById(id, custom) {
    var all = allTags(custom);
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return all[all.length - 1];
  }

  function speciesById(id) {
    for (var i = 0; i < SPECIES.length; i++) if (SPECIES[i].id === id) return SPECIES[i];
    return SPECIES[0];
  }

  return {
    MIN_MINUTES: MIN_MINUTES,
    MAX_MINUTES: MAX_MINUTES,
    STEP_MINUTES: STEP_MINUTES,
    PRESET_MINUTES: PRESET_MINUTES,
    DEFAULT_GRACE_SEC: DEFAULT_GRACE_SEC,
    TAGS: TAGS,
    SPECIES: SPECIES,
    SEASONS: SEASONS,

    hashString: hashString,
    mulberry32: mulberry32,
    makeSeed: makeSeed,

    dayKey: dayKey,
    dayStart: dayStart,
    addDays: addDays,
    daysBetween: daysBetween,
    fmtClock: fmtClock,
    fmtMinutes: fmtMinutes,
    fmtHM: fmtHM,

    clampMinutes: clampMinutes,
    createSession: createSession,
    elapsedMs: elapsedMs,
    remainingMs: remainingMs,
    progress: progress,
    judge: judge,
    finish: finish,

    computeStreak: computeStreak,
    summary: summary,
    allTags: allTags,
    tagById: tagById,
    speciesById: speciesById
  };
});
