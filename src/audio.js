/* 同林 · audio.js —— 白噪音全部现场合成，不加载任何音频文件。
   雨 / 风 / 咖啡馆三种，各自一段两秒的噪声循环经过不同滤波。 */
(function (root) {
  'use strict';
  var TL = root.TL = root.TL || {};

  var ctx = null;
  var master = null;
  var current = null;      // { src, nodes:[], kind }
  var volume = 0.6;
  var muted = false;

  var KINDS = {
    rain: {
      name: '雨',
      build: function (context, out) {
        var src = context.createBufferSource();
        src.buffer = noiseBuffer(context, 'white', 3);
        src.loop = true;
        var hp = context.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 700;
        var lp = context.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 6800;
        lp.Q.value = 0.4;
        var shelf = context.createBiquadFilter();
        shelf.type = 'peaking';
        shelf.frequency.value = 2400;
        shelf.gain.value = -3;
        src.connect(hp).connect(lp).connect(shelf).connect(out);
        src.start();
        return { src: src, nodes: [hp, lp, shelf] };
      }
    },
    wind: {
      name: '风',
      build: function (context, out) {
        var src = context.createBufferSource();
        src.buffer = noiseBuffer(context, 'brown', 4);
        src.loop = true;
        var lp = context.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 520;
        lp.Q.value = 0.7;
        var swell = context.createGain();
        swell.gain.value = 0.62;
        // 0.06Hz 的缓慢起伏：呼吸感
        var lfo = context.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 0.06;
        var lfoGain = context.createGain();
        lfoGain.gain.value = 0.28;
        lfo.connect(lfoGain).connect(swell.gain);
        lfo.start();
        src.connect(lp).connect(swell).connect(out);
        return { src: src, nodes: [lp, swell, lfoGain], stopped: [lfo] };
      }
    },
    cafe: {
      name: '咖啡馆',
      build: function (context, out) {
        var src = context.createBufferSource();
        src.buffer = noiseBuffer(context, 'pink', 4);
        src.loop = true;
        var bp = context.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 900;
        bp.Q.value = 0.55;
        var lp = context.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 3400;
        var shimmer = context.createGain();
        shimmer.gain.value = 0.55;
        var lfo = context.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 0.17;
        var lfoGain = context.createGain();
        lfoGain.gain.value = 0.16;
        lfo.connect(lfoGain).connect(shimmer.gain);
        lfo.start();
        src.connect(bp).connect(lp).connect(shimmer).connect(out);
        return { src: src, nodes: [bp, lp, shimmer], stopped: [lfo] };
      }
    }
  };

  function noiseBuffer(context, kind, seconds) {
    var len = Math.floor(context.sampleRate * seconds);
    var buffer = context.createBuffer(1, len, context.sampleRate);
    var data = buffer.getChannelData(0);
    var i;
    if (kind === 'white') {
      for (i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.55;
    } else if (kind === 'brown') {
      var last = 0;
      for (i = 0; i < len; i++) {
        var w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        data[i] = last * 3.2;
      }
    } else { // pink —— Paul Kellet 近似
      var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (i = 0; i < len; i++) {
        var white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  function ensureCtx() {
    if (ctx) return ctx;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : volume;
      master.connect(ctx.destination);
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function unlock() {
    var c = ensureCtx();
    if (c && c.state === 'suspended') { c.resume().catch(function () {}); }
    return !!c;
  }

  function stop() {
    if (!current) return;
    try { current.src.stop(); } catch (e) { /* 已经停过 */ }
    if (current.stopped) {
      current.stopped.forEach(function (n) { try { n.stop(); } catch (e) {} });
    }
    current = null;
  }

  function play(kind) {
    var c = ensureCtx();
    if (!c) return false;
    if (c.state === 'suspended') c.resume().catch(function () {});
    var cfg = KINDS[kind];
    if (!cfg) { stop(); return false; }
    if (current && current.kind === kind) return true;
    stop();
    try {
      var built = cfg.build(c, master);
      current = { kind: kind, src: built.src, nodes: built.nodes, stopped: built.stopped };
      return true;
    } catch (e) {
      current = null;
      return false;
    }
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (master && ctx) {
      master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.05);
    }
  }

  function setMuted(m) {
    muted = !!m;
    if (master && ctx) {
      master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.05);
    }
  }

  function isPlaying(kind) {
    return !!(current && (!kind || current.kind === kind));
  }

  // 短促的提示音，用于开始 / 完成
  function ping(type) {
    var c = ensureCtx();
    if (!c || muted) return;
    if (c.state === 'suspended') c.resume().catch(function () {});
    var t = c.currentTime;
    var osc = c.createOscillator();
    var g = c.createGain();
    osc.type = 'sine';
    var base = type === 'done' ? 660 : 440;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.5, t + 0.18);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12 * (muted ? 0 : 1), t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + 0.55);
  }

  TL.audio = {
    KINDS: KINDS,
    unlock: unlock,
    play: play,
    stop: stop,
    setVolume: setVolume,
    setMuted: setMuted,
    isPlaying: isPlaying,
    ping: ping,
    get supported() { return !!(root.AudioContext || root.webkitAudioContext); }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
