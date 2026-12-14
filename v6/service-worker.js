// 同林 · service-worker.js —— 把界面文件缓存下来，断网/弱网也能打开。
// 只在 https 或 localhost 下生效；本地双击 index.html 时浏览器会忽略它，不影响使用。
const CACHE = 'tonglin-v6-v37';
const FILES = [
  './',
  './index.html',
  './src/style.css?v=37',
  './src/mqtt-ws.js?v=37',
  './src/room.js?v=37',
  './src/account.js?v=37',
  './src/stats.js?v=37',
  './src/qrcode.js?v=37',
  './src/cloud.js?v=37',
  './src/paired.js?v=37',
  './src/lodge.js?v=37',
  './src/app.js?v=37',
  './src/engine.js?v=37',
  './src/forest.js?v=37',
  './src/audio.js?v=37',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  './src/trees/oak_seedling.png',
  './src/trees/oak_young.png',
  './src/trees/oak_small.png',
  './src/trees/oak_mature.png',
  './src/trees/pine_seedling.png',
  './src/trees/pine_young.png',
  './src/trees/pine_small.png',
  './src/trees/pine_mature.png',
  './src/trees/cherry_seedling.png',
  './src/trees/cherry_young.png',
  './src/trees/cherry_small.png',
  './src/trees/cherry_mature.png',
  './src/trees/willow_seedling.png',
  './src/trees/willow_young.png',
  './src/trees/willow_small.png',
  './src/trees/willow_mature.png',
  './manifest.json'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return c.addAll(FILES);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) {
        return k.indexOf('tonglin-v6-') === 0 && k !== CACHE;
      }).map(function (k) {
        return caches.delete(k);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;

  // 页面本身走网络优先：这样改了 index.html 能立刻生效，
  // 缓存只作断网兜底。之前缓存优先导致更新永远到不了用户眼前。
  var isDoc = e.request.mode === 'navigate' ||
    (e.request.headers.get('accept') || '').indexOf('text/html') >= 0;
  if (isDoc) {
    e.respondWith(
      fetch(e.request).then(function (res) {
        if (!res.ok) return res;
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
        return res;
      }).catch(function () {
        return caches.match(e.request, {cacheName: CACHE}).then(function (hit) {
          return hit || caches.match('./index.html', {cacheName: CACHE});
        });
      })
    );
    return;
  }

  e.respondWith(
    caches.match(e.request, {cacheName: CACHE}).then(function (hit) {
      if (hit) return hit;
      return fetch(e.request).then(function (res) {
        // 顺手缓存同源的新文件
        if (res && res.status === 200 && e.request.url.indexOf(self.location.origin) === 0) {
          const copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
        }
        return res;
      }).catch(function () {
        return Response.error();
      });
    })
  );
});

