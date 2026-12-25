/* __VERSION__은 서버가 파일 내용으로 만든 값으로 바꿔 보낸다. 새 버전은 앱을 다음에 열 때 적용된다. */
var VERSION = 'app-v__VERSION__', SPRITES = 'sprites-v1';
var FILES = ['./', 'index.html', 'parent.html', 'style.css', 'logic.js', 'dex.js', 'art.js', 'ui.js', 'net.js', 'weather.js', 'places.js', 'plans.js', 'play.js', 'app.js', 'parent.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-512.png'];
var SPRITE_BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/';

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    // 같은 도메인의 다른 앱 캐시는 건드리지 않는다.
    return Promise.all(keys.filter(function (k) { return k.indexOf('app-v') === 0 && k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var url = e.request.url;
  if (e.request.method !== 'GET') return;
  if (url.indexOf(SPRITE_BASE) === 0) {
    e.respondWith(caches.open(SPRITES).then(function (c) {
      return c.match(url).then(function (hit) {
        return hit || fetch(url, { mode: 'cors' }).then(function (r) {
          if (r.ok) c.put(url, r.clone());
          return r;
        });
      });
    }));
  } else if (url.indexOf(self.registration.scope) === 0 && url.indexOf('/api/') === -1) {
    e.respondWith(caches.open(VERSION).then(function (c) {
      return c.match(e.request, { ignoreSearch: true }).then(function (hit) { return hit || fetch(e.request); });
    }));
  }
});
