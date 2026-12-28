var CACHE = 'bac-shell-v103';
var AUDIO_CACHE = 'bac-audio-v1';
var AUDIO_MAX_FILES = 40;
var AUDIO_MAX_BYTES = 45 * 1024 * 1024;
var ASSETS = [
  './',
  './index.html',
  './styles.css?v=67',
  './app.js?v=67',
  './manifest.json',
  './data/content.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) { return c.addAll(ASSETS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) {
        return k !== CACHE && k !== AUDIO_CACHE;
      }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function fromCache(req) {
  return caches.match(req, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    if (req.mode === 'navigate') {
      return caches.match('./index.html').then(function (h) { return h || caches.match('./'); });
    }
    return null;
  }).then(function (hit) {
    return hit || Response.error();
  });
}

function trimAudio(cache) {
  return cache.keys().then(function (keys) {
    var sizes = [];
    return Promise.all(keys.map(function (k) {
      return cache.match(k).then(function (r) {
        return r ? parseInt(r.headers.get('content-length') || '0', 10) || 0 : 0;
      });
    })).then(function (list) {
      sizes = list;
      var total = sizes.reduce(function (a, b) { return a + b; }, 0);
      var i = 0;
      var ops = [];
      while (i < keys.length && (keys.length - i > AUDIO_MAX_FILES || total > AUDIO_MAX_BYTES)) {
        total -= sizes[i];
        ops.push(cache.delete(keys[i]));
        i++;
      }
      return Promise.all(ops);
    });
  });
}

function audioResponse(req) {
  return caches.open(AUDIO_CACHE).then(function (cache) {
    return cache.match(req.url, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      var full = new Request(req.url, { method: 'GET', mode: 'same-origin', credentials: 'same-origin' });
      return fetch(full).then(function (res) {
        if (res && res.status === 200) {
          var copy = res.clone();
          cache.put(req.url, copy).then(function () { return trimAudio(cache); }).catch(function () {});
        }
        return res;
      }).catch(function () {
        return Response.error();
      });
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.indexOf('/audio/') === 0) {
    e.respondWith(audioResponse(req));
    return;
  }

  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
        return res;
      }
      return fromCache(req).then(function (hit) { return hit || res; });
    }).catch(function () { return fromCache(req); })
  );
});
