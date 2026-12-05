/* 同林 · stats.js —— 统计数据计算与绘制（网页版）。
   不依赖 DOM，计算部分可单独测试；绘制部分接收 canvas。 */
(function (root) {
  'use strict';

  var DAY = 86400000;

  function dayKey(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  function dayStart(ts) {
    var d = new Date(ts);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }

  // 最近 7 天每天专注分钟（含今天），索引 0 = 六天前
  function weekMinutes(sessions, nowTs) {
    var now = nowTs == null ? Date.now() : nowTs;
    var today = dayStart(now);
    var out = [];
    for (var i = 6; i >= 0; i--) {
      out.push({ ts: today - i * DAY, min: 0 });
    }
    (sessions || []).forEach(function (s) {
      if (s.status !== 'done') return;
      var t = dayStart(s.endedAt == null ? s.endsAt : s.endedAt);
      for (var i = 0; i < out.length; i++) {
        if (out[i].ts === t) { out[i].min += s.minutes; break; }
      }
    });
    return out;
  }

  // 最近一年每天分钟：返回 { startTs, days: [{ts, min}] }，共 364 天
  function yearHeat(sessions, nowTs) {
    var now = nowTs == null ? Date.now() : nowTs;
    var today = dayStart(now);
    var start = today - 363 * DAY;
    var map = {};
    var days = [];
    for (var i = 0; i < 364; i++) {
      var ts = start + i * DAY;
      var d = { ts: ts, min: 0 };
      days.push(d);
      map[dayKey(ts)] = d;
    }
    (sessions || []).forEach(function (s) {
      if (s.status !== 'done') return;
      var t = dayStart(s.endedAt == null ? s.endsAt : s.endedAt);
      var k = dayKey(t);
      if (map[k]) map[k].min += s.minutes;
    });
    return { startTs: start, days: days };
  }

  // 各标签累计分钟
  function tagBreakdown(sessions) {
    var out = {};
    (sessions || []).forEach(function (s) {
      if (s.status !== 'done') return;
      out[s.tag] = (out[s.tag] || 0) + s.minutes;
    });
    return out;
  }

  // 本周 vs 上周：都是滚动 7 天（今天往前 7 天 vs 再往前 7 天）
  function weekCompare(sessions, nowTs) {
    var now = nowTs == null ? Date.now() : nowTs;
    var today = dayStart(now);
    var thisFrom = today - 6 * DAY;
    var thisTo = today + DAY;
    var lastFrom = today - 13 * DAY;
    var lastTo = today - 6 * DAY;

    var cur = 0, prev = 0;
    (sessions || []).forEach(function (s) {
      if (s.status !== 'done') return;
      var t = dayStart(s.endedAt == null ? s.endsAt : s.endedAt);
      if (t >= thisFrom && t < thisTo) cur += s.minutes;
      else if (t >= lastFrom && t < lastTo) prev += s.minutes;
    });

    return {
      thisWeek: cur,
      lastWeek: prev,
      diff: cur - prev,
      pct: prev > 0 ? Math.round((cur - prev) * 100 / prev) : (cur > 0 ? 100 : 0)
    };
  }

  // 汇总：最近 7 天总和、单日最高
  function summary(sessions, nowTs) {
    var wk = weekMinutes(sessions, nowTs);
    var total = 0, best = 0;
    wk.forEach(function (d) {
      total += d.min;
      if (d.min > best) best = d.min;
    });
    return { weekTotal: total, bestDay: best, days: wk };
  }

  /* ---------------- 绘制 ---------------- */

  // 按屏幕像素比设置 canvas，避免被 CSS 拉大后糊掉。
  // 返回 2D 上下文和「逻辑宽高」（CSS 像素），绘制都用逻辑尺寸。
  function fitCanvas(cv, aspect) {
    var dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    var cssW = cv.clientWidth || cv.parentNode.clientWidth || 340;
    var cssH = Math.round(cssW * aspect);
    cv.style.height = cssH + 'px';
    cv.width = Math.round(cssW * dpr);
    cv.height = Math.round(cssH * dpr);
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: cssW, h: cssH };
  }

  function roundRect(ctx, x, y, w, h, r) {
    if (h < r * 2) r = h / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // 周柱状图。返回绘制用的几何信息，方便点击命中（暂不用）
  function drawWeek(ctx, W, H, days, opts) {
    opts = opts || {};
    var padL = 34, padR = 8, padT = 26, padB = 26;
    var bw = (W - padL - padR) / days.length;
    var maxMin = 1;
    days.forEach(function (d) { if (d.min > maxMin) maxMin = d.min; });
    var axisTop = Math.ceil(maxMin / 30) * 30;

    ctx.clearRect(0, 0, W, H);
    ctx.font = '11px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 横向网格 + 刻度
    var gridN = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.07)';
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    for (var g = 0; g <= gridN; g++) {
      var v = axisTop * g / gridN;
      var y = H - padB - (H - padT - padB) * (g / gridN);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(W - padR, y);
      ctx.stroke();
      if (g > 0) ctx.fillText(String(Math.round(v)), padL - 16, y);
    }

    var accent = opts.accent || '#3f7d5a';
    days.forEach(function (d, i) {
      var x = padL + i * bw + bw * 0.22;
      var w = bw * 0.56;
      var hgt = (H - padT - padB) * (d.min / axisTop);
      if (hgt < 2 && d.min > 0) hgt = 2;
      var y = H - padB - hgt;
      ctx.fillStyle = d.min > 0 ? accent : 'rgba(0,0,0,0.06)';
      roundRect(ctx, x, y, w, Math.max(hgt, 2), 4);
      ctx.fill();
      if (d.min > 0) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillText(String(d.min), x + w / 2, y - 9);
      }
      // 日期
      var dt = new Date(d.ts);
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillText((dt.getMonth() + 1) + '/' + dt.getDate(), x + w / 2, H - padB + 13);
    });
  }

  // 一年热力图：7 行 × 52 列
  function drawHeat(ctx, W, H, data, opts) {
    opts = opts || {};
    var padL = 6, padT = 6, padB = 6;
    var cols = 52, rows = 7;
    var cell = Math.min((W - padL * 2) / cols, (H - padT - padB) / rows);
    var accent = opts.accent || '#3f7d5a';

    ctx.clearRect(0, 0, W, H);
    var days = data.days;
    // 按周对齐：第一天所在周
    var firstDow = new Date(days[0].ts).getDay(); // 0=周日
    for (var i = 0; i < days.length; i++) {
      var idx = i + firstDow;
      var col = Math.floor(idx / 7);
      var row = idx % 7;
      if (col >= cols) break;
      var d = days[i];
      var level = 0;
      if (d.min > 0) level = 1;
      if (d.min >= 30) level = 2;
      if (d.min >= 90) level = 3;
      var colors = ['rgba(0,0,0,0.055)', 'rgba(63,125,90,0.28)', 'rgba(63,125,90,0.58)', accent];
      ctx.fillStyle = d.min > 0 ? colors[level] : colors[0];
      ctx.fillRect(padL + col * cell, padT + row * cell, cell - 2, cell - 2);
    }
    return { cell: cell, padL: padL, padT: padT };
  }

  // 标签分布：横条
  function drawTags(ctx, W, H, items) {
    ctx.clearRect(0, 0, W, H);
    var total = 0;
    items.forEach(function (it) { total += it.min; });
    if (!total) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.font = '13px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('还没有记录', W / 2, H / 2);
      return;
    }
    var rowH = Math.min(34, H / items.length);
    var padL = 8, padR = 8;
    ctx.font = '12px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textBaseline = 'middle';
    items.forEach(function (it, i) {
      var y = i * rowH + 3;
      var bw = W - padL - padR - 130;
      var w = bw * (it.min / total);
      ctx.fillStyle = 'rgba(0,0,0,0.06)';
      roundRect(ctx, padL + 62, y + 6, bw, rowH - 14, 5);
      ctx.fill();
      ctx.fillStyle = it.color;
      roundRect(ctx, padL + 62, y + 6, Math.max(w, 3), rowH - 14, 5);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.62)';
      ctx.textAlign = 'right';
      ctx.fillText(it.name, padL + 54, y + rowH / 2);
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillText(it.min + ' 分钟 · ' + Math.round(it.min * 100 / total) + '%', padL + 68 + bw, y + rowH / 2);
    });
  }

  var api = {
    weekMinutes: weekMinutes,
    weekCompare: weekCompare,
    yearHeat: yearHeat,
    tagBreakdown: tagBreakdown,
    summary: summary,
    fitCanvas: fitCanvas,
    drawWeek: drawWeek,
    drawHeat: drawHeat,
    drawTags: drawTags
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  root.TL = root.TL || {};
  root.TL.stats = api;
})(typeof window !== 'undefined' ? window : globalThis);
