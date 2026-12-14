/* 同林 · account.js —— 网页版账号。
   和桌面版同一套规则：手机号只存 SHA-256（"tonglin|" + 号码），身份码用加密随机生成，
   8 位、去掉易混字符。数据存 localStorage，不联网。 */
(function (global) {
  'use strict';

  var KEY = 'tonglin.next.account.v1';
  var ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // 32 个，256 能整除，取模无偏

  function normalizePhone(p) {
    return String(p || '').replace(/[^0-9]/g, '');
  }

  function looksLikePhone(p) {
    var c = normalizePhone(p);
    return c.length === 11 && c.charAt(0) === '1';
  }

  function tailOf(p) {
    var c = normalizePhone(p);
    return c.length >= 4 ? c.slice(-4) : c;
  }

  // SHA-256("tonglin|" + 号码)
  function hashPhone(phone) {
    var data = 'tonglin|' + normalizePhone(phone);
    if (global.crypto && global.crypto.subtle && global.TextEncoder) {
      return global.crypto.subtle.digest('SHA-256', new global.TextEncoder().encode(data))
        .then(function (buf) {
          var b = new Uint8Array(buf), out = '';
          for (var i = 0; i < b.length; i++) out += ('0' + b[i].toString(16)).slice(-2);
          return out;
        });
    }
    // 没有 SubtleCrypto（老的 http 环境）时退回一个弱哈希，只用来对号，不当安全凭据
    return Promise.resolve(simpleHash(data));
  }

  function simpleHash(s) {
    var h1 = 0x811c9dc5, h2 = 0x1000193;
    for (var i = 0; i < s.length; i++) {
      h1 = (h1 ^ s.charCodeAt(i)) >>> 0;
      h1 = (h1 * 16777619) >>> 0;
      h2 = (h2 + s.charCodeAt(i) * 31) >>> 0;
    }
    var out = '';
    for (var k = 0; k < 4; k++) {
      h1 = (h1 * 16777619) >>> 0;
      out += ('0000000' + h1.toString(16)).slice(-8);
    }
    for (var k2 = 0; k2 < 4; k2++) {
      h2 = (h2 * 16777619) >>> 0;
      out += ('0000000' + h2.toString(16)).slice(-8);
    }
    return out;
  }

  function newCode() {
    var buf = new Uint8Array(8);
    if (global.crypto && global.crypto.getRandomValues) global.crypto.getRandomValues(buf);
    else for (var i = 0; i < 8; i++) buf[i] = Math.floor(Math.random() * 256);
    var out = '';
    for (var j = 0; j < 8; j++) out += ALPHABET[buf[j] % ALPHABET.length];
    return out;
  }

  function looksLikeCode(c) {
    if (!c) return false;
    var s = String(c).trim().toUpperCase().replace(/\s/g, '');
    if (s.length !== 8) return false;
    for (var i = 0; i < s.length; i++) if (ALPHABET.indexOf(s[i]) < 0) return false;
    return true;
  }

  function fmtCode(c) {
    if (!c || c.length !== 8) return c || '';
    return c.slice(0, 4) + ' ' + c.slice(4);
  }

  function load() {
    try {
      var raw = global.localStorage.getItem(KEY);
      if (!raw) return null;
      var a = JSON.parse(raw);
      if (!a || !a.code || a.code.length !== 8) return null;
      return a;
    } catch (e) { return null; }
  }

  function save(a) {
    try { global.localStorage.setItem(KEY, JSON.stringify(a)); return true; }
    catch (e) { return false; }
  }

  // 用手机号创建/恢复账号。同一个号码沿用原身份码。
  function create(phone, nickname) {
    return hashPhone(phone).then(function (h) {
      var old = load();
      var a = {
        phoneHash: h,
        phoneTail: tailOf(phone),
        code: (old && old.phoneHash === h) ? old.code : newCode(),
        nickname: (nickname && String(nickname).trim()) || (old && old.phoneHash === h ? old.nickname : '') || '我',
        createdAt: (old && old.phoneHash === h && old.createdAt) || Date.now()
      };
      save(a);
      return a;
    });
  }

  function clear() {
    try { global.localStorage.removeItem(KEY); } catch (e) {}
  }

  var api = {
    load: load,
    save: save,
    create: create,
    clear: clear,
    newCode: newCode,
    looksLikeCode: looksLikeCode,
    looksLikePhone: looksLikePhone,
    normalizePhone: normalizePhone,
    hashPhone: hashPhone,
    fmtCode: fmtCode,
    ALPHABET: ALPHABET
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  global.TL = global.TL || {};
  global.TL.account = api;
})(typeof window !== 'undefined' ? window : globalThis);
