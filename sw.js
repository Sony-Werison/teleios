const CACHE_NAME = 'teleios-shell-v154';
const BIBLE_ART_CACHE = 'teleios-bible-art-v1';
const APP_SHELL = [
  './',
  './index.html',
  './style.css',
  './app.bundle.js',
  './manifest.webmanifest',
  './assets/fonts/libre-baskerville-latin-400-italic.woff2',
  './assets/fonts/libre-baskerville-latin-400-normal.woff2',
  './assets/fonts/libre-baskerville-latin-700-italic.woff2',
  './assets/fonts/libre-baskerville-latin-700-normal.woff2',
  './assets/fonts/lora-latin-400-italic.woff2',
  './assets/fonts/lora-latin-400-normal.woff2',
  './assets/fonts/lora-latin-700-italic.woff2',
  './assets/fonts/lora-latin-700-normal.woff2',
  './assets/fonts/poppins-latin-400-italic.woff2',
  './assets/fonts/poppins-latin-400-normal.woff2',
  './assets/fonts/poppins-latin-700-italic.woff2',
  './assets/fonts/poppins-latin-700-normal.woff2',
  './assets/teleios-icon.png',
  './assets/teleios-app-180.png',
  './assets/teleios-app-192.png',
  './assets/teleios-app-512.png',
  './assets/teleios-maskable-512.png',
  './assets/teleios-pwa.svg'
];
const SHELL_PATHNAMES = new Set(APP_SHELL.map(path => new URL(path, self.location.href).pathname));
const NETWORK_FIRST_PATHS = ['/app.bundle.js', '/style.css', '/manifest.webmanifest'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.allSettled(APP_SHELL.map(asset => cache.add(asset)))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key => key.startsWith('teleios-shell-') && key !== CACHE_NAME)
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/auth-callback.html') || url.pathname.includes('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            caches.open(CACHE_NAME).then(cache => cache.put('./index.html', response.clone())).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true }))
    );
    return;
  }

  // On-demand cache for optional Bible backdrop art (only caches images actually viewed)
  if (url.pathname.includes('/assets/bible-art/')) {
    event.respondWith(
      caches.open(BIBLE_ART_CACHE).then(cache =>
        cache.match(request).then(cached => {
          if (cached) return cached;
          return fetch(request).then(response => {
            if (response.ok) cache.put(request, response.clone()).catch(() => {});
            return response;
          });
        })
      )
    );
    return;
  }

  if (!SHELL_PATHNAMES.has(url.pathname)) return;

  if (NETWORK_FIRST_PATHS.some(suffix => url.pathname.endsWith(suffix))) {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone())).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request, { ignoreSearch: true }))
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(cached =>
      cached || fetch(request).then(response => {
        if (response.ok) {
          caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone())).catch(() => {});
        }
        return response;
      })
    )
  );
});
