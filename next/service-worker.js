// 同林 · service-worker.js —— 把界面文件缓存下来，断网/弱网也能打开。
// 只在 https 或 localhost 下生效；本地双击 index.html 时浏览器会忽略它，不影响使用。
const CACHE = 'tonglin-next-v1'; // 独立命名：别和根目录那版的 tonglin-v2 抢同一个 cache
const FILES = [
  './',
  './index.html',
  './src/style.css',
  './src/mqtt-ws.js',
  './src/room.js',
  './src/app.js',
  './src/engine.js',
  './src/forest.js',
  './src/audio.js',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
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
        // 只清理本目录这一支的旧版本，根目录那版的缓存留给旧版用
        return k.indexOf('tonglin-next-') === 0 && k !== CACHE;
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
  e.respondWith(
    caches.match(e.request).then(function (hit) {
      if (hit) return hit;
      return fetch(e.request).then(function (res) {
        // 顺手缓存同源的新文件
        if (res && res.status === 200 && e.request.url.indexOf(self.location.origin) === 0) {
          const copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
        }
        return res;
      }).catch(function () {
        return caches.match('./index.html');
      });
    })
  );
});

