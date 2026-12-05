/* 同林 · forest.js —— 树是画出来的，不是贴图。
   同一个 seed + 物种 + 季节，永远长出同一棵树：存种子就能重放整片林子。 */
(function (root) {
  'use strict';
  var TL = root.TL = root.TL || {};
  var E = TL.engine;

  var VB = { w: 100, h: 120, groundY: 116, rootX: 50 };

  var PALETTES = {
    spring: { bark: '#7d5c46', barkLight: '#9a7458', leaf: ['#9ad98a', '#7fc47a', '#b6e3a0'], accent: '#f7b8cd' },
    summer: { bark: '#6b4f3a', barkLight: '#8a6a50', leaf: ['#3e8e52', '#54a862', '#2f7a45'], accent: '#9ed88a' },
    autumn: { bark: '#6b4f3a', barkLight: '#8a6a50', leaf: ['#e0913c', '#c9523f', '#f0b95e'], accent: '#c9523f' },
    winter: { bark: '#8a8078', barkLight: '#a9a199', leaf: [], accent: '#dbe6f0' }
  };

  var SPECIES_CFG = {
    oak:    { depth: 6, initialLen: 22, decay: 0.74, angle: 0.62, fork: 2, width: 5.4, leafShape: 'blob' },
    pine:   { depth: 5, initialLen: 26, decay: 0.70, angle: 0.40, fork: 2, width: 5.0, leafShape: 'needle' },
    cherry: { depth: 6, initialLen: 21, decay: 0.73, angle: 0.68, fork: 2, width: 5.0, leafShape: 'blossom' },
    willow: { depth: 6, initialLen: 22, decay: 0.72, angle: 0.78, fork: 2, width: 5.2, leafShape: 'drape' }
  };

  var MAX_NODES = 260;

  /* ---- 位图素材：四个树种 × 四阶段 ---- */
  var ART_SPECIES = { oak: 1, pine: 1, cherry: 1, willow: 1 };

  function hasArt(speciesId) {
    return !!ART_SPECIES[speciesId];
  }

  function stageOf(progress) {
    if (progress >= 0.78) return 'mature';
    if (progress >= 0.52) return 'small';
    if (progress >= 0.26) return 'young';
    return 'seedling';
  }

  function artSrc(speciesId, progress) {
    return 'src/trees/' + speciesId + '_' + stageOf(progress) + '.png';
  }

  // 森林页用：直接给一段 <img>
  function imgMarkup(speciesId, progress) {
    if (!hasArt(speciesId)) return '';
    return '<img class="tree-img" alt="" src="' + artSrc(speciesId, progress == null ? 1 : progress) + '">';
  }

  function mountImage(container, tree, p) {
    container.innerHTML = '';
    var img = document.createElement('img');
    img.className = 'tree-img';
    img.alt = '';
    container.appendChild(img);

    var lastStage = '';
    function paint(pp) {
      var st = stageOf(pp);
      if (st === lastStage) return;      // 阶段没变就不换图
      lastStage = st;
      img.src = 'src/trees/' + tree.species + '_' + st + '.png';
    }
    paint(p);
    return { paint: paint, svg: null, img: img };
  }

  function buildTree(speciesId, seed, seasonId) {
    var cfg = SPECIES_CFG[speciesId] || SPECIES_CFG.oak;
    var pal = PALETTES[seasonId] || PALETTES.summer;
    var rand = E.mulberry32((seed >>> 0) ^ E.hashString(speciesId + '|' + seasonId));

    var branches = [];
    var leaves = [];

    var stepBirth = 0.9 / (cfg.depth + 2);

    function grow(x, y, angle, len, width, depth) {
      if (branches.length >= MAX_NODES) return;

      // 轻微弯曲：用二次贝塞尔，控制点沿法线偏一点
      var bend = (rand() - 0.5) * len * 0.45;
      var nx = Math.cos(angle);
      var ny = Math.sin(angle);
      var ex = x + Math.sin(angle) * len;
      var ey = y - Math.cos(angle) * len;
      var cx = x + Math.sin(angle) * len * 0.55 + nx * bend;
      var cy = y - Math.cos(angle) * len * 0.55 + ny * bend;

      var birth = depth * stepBirth + (rand() - 0.5) * 0.04;
      var span = stepBirth * 1.7;

      branches.push({
        x1: x, y1: y, cx: cx, cy: cy, x2: ex, y2: ey,
        width: width, birth: Math.max(0, birth), span: span, depth: depth,
        len: Math.sqrt((ex - x) * (ex - x) + (ey - y) * (ey - y))
      });

      if (depth >= cfg.depth) {
        addLeaves(ex, ey, angle, depth);
        return;
      }

      var forks = cfg.fork + (rand() < 0.35 ? 1 : 0);
      var spread = cfg.angle * (0.75 + rand() * 0.5);

      for (var i = 0; i < forks; i++) {
        var t = forks === 1 ? 0 : (i / (forks - 1)) * 2 - 1;      // -1 .. 1
        var na = angle + t * spread + (rand() - 0.5) * 0.16;
        var nl = len * (cfg.decay + (rand() - 0.5) * 0.06);
        var nw = width * 0.68;
        grow(ex, ey, na, nl, nw, depth + 1);
      }
    }

    function addLeaves(x, y, angle, depth) {
      var shape = cfg.leafShape;

      if (pal.leaf.length === 0) {                 // 冬天：只剩枝，偶尔一点雪
        if (rand() < 0.35) {
          leaves.push({
            type: 'blob', cx: x, cy: y, r: 1.1 + rand() * 0.6,
            birth: 0.8 + rand() * 0.15, color: pal.accent, opacity: 0.85
          });
        }
        return;
      }

      if (shape === 'needle') {
        var n = 4 + Math.floor(rand() * 3);
        for (var i = 0; i < n; i++) {
          var a = angle + (rand() - 0.5) * 1.6;
          var l = 5 + rand() * 4;
          leaves.push({
            type: 'line',
            x1: x, y1: y,
            x2: x + Math.sin(a) * l, y2: y - Math.cos(a) * l * 0.55,
            birth: 0.72 + rand() * 0.2,
            color: pal.leaf[Math.floor(rand() * pal.leaf.length)],
            width: 1.2 + rand() * 0.6
          });
        }
        return;
      }

      if (shape === 'drape') {
        var m = 2 + Math.floor(rand() * 2);
        for (var j = 0; j < m; j++) {
          var dl = 8 + rand() * 7;
          leaves.push({
            type: 'drape',
            x1: x + (rand() - 0.5) * 3, y1: y,
            x2: x + (rand() - 0.5) * 5, y2: y + dl,
            birth: 0.74 + rand() * 0.18,
            color: pal.leaf[Math.floor(rand() * pal.leaf.length)],
            width: 1.4 + rand() * 0.5
          });
        }
        return;
      }

      var count = shape === 'blossom' ? 3 + Math.floor(rand() * 3) : 3 + Math.floor(rand() * 3);
      for (var k = 0; k < count; k++) {
        var rr = shape === 'blossom' ? 1.6 + rand() * 1.5 : 2.0 + rand() * 2.2;
        leaves.push({
          type: 'blob',
          cx: x + (rand() - 0.5) * 7,
          cy: y + (rand() - 0.5) * 7,
          r: rr,
          birth: 0.74 + rand() * 0.2,
          color: shape === 'blossom'
            ? (rand() < 0.6 ? pal.accent : pal.leaf[0])
            : pal.leaf[Math.floor(rand() * pal.leaf.length)],
          opacity: 0.82 + rand() * 0.18
        });
      }
    }

    // 主干从根长起，稍微带点倾斜
    var lean = (rand() - 0.5) * 0.16;
    grow(VB.rootX, VB.groundY, lean, cfg.initialLen, cfg.width, 0);

    return { species: speciesId, season: seasonId, seed: seed, palette: pal, branches: branches, leaves: leaves };
  }

  /* ---------------- 渲染 ---------------- */

  function f(n) { return Math.round(n * 100) / 100; }

  function branchPathD(b) {
    return 'M' + f(b.x1) + ' ' + f(b.y1) +
      'Q' + f(b.cx) + ' ' + f(b.cy) + ' ' + f(b.x2) + ' ' + f(b.y2);
  }

  function branchLen(b) {
    // 二次贝塞尔长度的够用近似
    var d1 = Math.sqrt((b.cx - b.x1) * (b.cx - b.x1) + (b.cy - b.y1) * (b.cy - b.y1));
    var d2 = Math.sqrt((b.x2 - b.cx) * (b.x2 - b.cx) + (b.y2 - b.cy) * (b.y2 - b.cy));
    return (d1 + d2) * 1.02;
  }

  function localGrow(item, p) {
    if (p <= item.birth) return 0;
    var span = item.span > 0 ? item.span : 0.12;   // 叶子没带 span，给个默认膨胀时长
    var g = (p - item.birth) / span;
    return g > 1 ? 1 : g;
  }

  function leafMarkup(l, p) {
    var g = localGrow(l, p);
    if (g <= 0) return '';
    var o = (l.opacity == null ? 1 : l.opacity) * g;
    if (l.type === 'line') {
      return '<line x1="' + f(l.x1) + '" y1="' + f(l.y1) + '" x2="' + f(l.x2) +
        '" y2="' + f(l.y2) + '" stroke="' + l.color + '" stroke-width="' + f(l.width) +
        '" stroke-linecap="round" opacity="' + f(o) + '"/>';
    }
    if (l.type === 'drape') {
      return '<path d="M' + f(l.x1) + ' ' + f(l.y1) + 'Q' + f(l.x2) + ' ' + f((l.y1 + l.y2) / 2) +
        ' ' + f(l.x2) + ' ' + f(l.y2) + '" fill="none" stroke="' + l.color + '" stroke-width="' +
        f(l.width) + '" stroke-linecap="round" opacity="' + f(o) + '"/>';
    }
    return '<circle cx="' + f(l.cx) + '" cy="' + f(l.cy) + '" r="' + f(l.r * (0.5 + g * 0.5)) +
      '" fill="' + l.color + '" opacity="' + f(o) + '"/>';
  }

  // 一次性字符串（主页里的静态树）
  function markup(tree, p, opts) {
    opts = opts || {};
    p = p == null ? 1 : p;
    var out = [];
    var pal = tree.palette;
    out.push('<svg class="tree-svg" viewBox="0 0 ' + VB.w + ' ' + VB.h + '" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">');

    // 地面阴影
    out.push('<ellipse cx="' + VB.rootX + '" cy="' + VB.groundY + '" rx="' + (16 + p * 8) +
      '" ry="2.2" fill="rgba(0,0,0,.10)"/>');

    for (var i = 0; i < tree.branches.length; i++) {
      var b = tree.branches[i];
      var g = localGrow(b, p);
      if (g <= 0) continue;
      var w = b.width * (0.55 + 0.45 * Math.min(1, b.depth / 3));
      out.push('<path d="' + branchPathD(b) + '" fill="none" stroke="' +
        (b.depth > 2 ? pal.barkLight : pal.bark) + '" stroke-width="' + f(Math.max(0.7, w * (0.6 + g * 0.4))) +
        '" stroke-linecap="round" stroke-dasharray="' + f(branchLen(b)) + ' ' + f(branchLen(b)) +
        '" stroke-dashoffset="' + f(branchLen(b) * (1 - g)) + '"/>');
    }

    for (var j = 0; j < tree.leaves.length; j++) {
      var lm = leafMarkup(tree.leaves[j], p);
      if (lm) out.push(lm);
    }

    out.push('</svg>');
    return out.join('');
  }

  /* 挂到 DOM 上，返回 paint(p) 供逐帧驱动 */
  function mount(container, tree, opts) {
    opts = opts || {};
    var p = opts.progress == null ? 0 : opts.progress;

    // 有素材就用位图（和桌面版同一套图），没有才回退程序生成
    if (hasArt(tree.species)) return mountImage(container, tree, p);

    var pal = tree.palette;
    var svgNS = 'http://www.w3.org/2000/svg';

    container.innerHTML = '';
    var svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'tree-svg');
    svg.setAttribute('viewBox', '0 0 ' + VB.w + ' ' + VB.h);
    svg.setAttribute('aria-hidden', 'true');

    var shadow = document.createElementNS(svgNS, 'ellipse');
    shadow.setAttribute('cx', VB.rootX);
    shadow.setAttribute('cy', VB.groundY);
    shadow.setAttribute('ry', '2.2');
    shadow.setAttribute('fill', 'rgba(0,0,0,.10)');
    svg.appendChild(shadow);

    var bEls = [];
    for (var i = 0; i < tree.branches.length; i++) {
      var b = tree.branches[i];
      var el = document.createElementNS(svgNS, 'path');
      el.setAttribute('d', branchPathD(b));
      el.setAttribute('fill', 'none');
      el.setAttribute('stroke', b.depth > 2 ? pal.barkLight : pal.bark);
      el.setAttribute('stroke-linecap', 'round');
      var L = branchLen(b);
      el.setAttribute('stroke-dasharray', L + ' ' + L);
      el.setAttribute('stroke-dashoffset', L);
      el.style.opacity = '0';
      svg.appendChild(el);
      bEls.push({ el: el, b: b, L: L });
    }

    var lEls = [];
    for (var j = 0; j < tree.leaves.length; j++) {
      var l = tree.leaves[j];
      var le;
      if (l.type === 'line' || l.type === 'drape') {
        le = document.createElementNS(svgNS, 'path');
        le.setAttribute('d', l.type === 'line'
          ? 'M' + f(l.x1) + ' ' + f(l.y1) + 'L' + f(l.x2) + ' ' + f(l.y2)
          : 'M' + f(l.x1) + ' ' + f(l.y1) + 'Q' + f(l.x2) + ' ' + f((l.y1 + l.y2) / 2) + ' ' + f(l.x2) + ' ' + f(l.y2));
        le.setAttribute('fill', 'none');
        le.setAttribute('stroke', l.color);
        le.setAttribute('stroke-width', l.width);
        le.setAttribute('stroke-linecap', 'round');
      } else {
        le = document.createElementNS(svgNS, 'circle');
        le.setAttribute('cx', l.cx);
        le.setAttribute('cy', l.cy);
        le.setAttribute('fill', l.color);
        le.setAttribute('r', 0);
      }
      le.style.opacity = '0';
      svg.appendChild(le);
      lEls.push({ el: le, l: l });
    }

    container.appendChild(svg);

    var lastP = -1;
    function paint(pp) {
      if (Math.abs(pp - lastP) < 0.0004) return;
      lastP = pp;
      shadow.setAttribute('rx', 16 + pp * 8);

      for (var i = 0; i < bEls.length; i++) {
        var it = bEls[i];
        if (it.settled) continue;                        // 已经长完的枝不再碰
        var g = localGrow(it.b, pp);
        if (g <= 0) { it.el.style.opacity = '0'; continue; }
        it.el.style.opacity = '1';
        it.el.setAttribute('stroke-width', Math.max(0.7, it.b.width * (0.55 + 0.45 * Math.min(1, it.b.depth / 3)) * (0.6 + g * 0.4)));
        if (g >= 1) {
          it.el.setAttribute('stroke-dashoffset', '0');
          it.settled = true;
        } else {
          it.el.setAttribute('stroke-dashoffset', it.L * (1 - g));
        }
      }

      for (var j = 0; j < lEls.length; j++) {
        var lj = lEls[j];
        if (lj.settled) continue;
        var lg = localGrow(lj.l, pp);
        if (lg <= 0) { lj.el.style.opacity = '0'; continue; }
        lj.el.style.opacity = String((lj.l.opacity == null ? 1 : lj.l.opacity) * lg);
        if (lj.l.type !== 'line' && lj.l.type !== 'drape') {
          lj.el.setAttribute('r', lj.l.r * (0.5 + lg * 0.5));
        }
        if (lg >= 1) lj.settled = true;
      }
    }

    paint(p);
    return { paint: paint, svg: svg };
  }

  TL.forest = {
    hasArt: hasArt,
    stageOf: stageOf,
    artSrc: artSrc,
    imgMarkup: imgMarkup,
    VB: VB,
    PALETTES: PALETTES,
    buildTree: buildTree,
    markup: markup,
    mount: mount
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
