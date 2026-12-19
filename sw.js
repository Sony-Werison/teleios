const CACHE_NAME = 'teleios-shell-v129';
const APP_SHELL = [
  './',
  './index.html',
  './style.css?v=20261218-10',
  './app.bundle.js?v=20261218-29',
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
  './assets/teleios-app-180.png',
  './assets/teleios-app-192.png',
  './assets/teleios-app-512.png',
  './assets/teleios-pwa.svg?v=20261208-13'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('teleios-shell-') && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/auth-callback.html')) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('./index.html')));
    return;
  }

  if (!APP_SHELL.some(path => new URL(path, self.location.href).pathname === url.pathname)) return;
  if (url.pathname.endsWith('/app.bundle.js') || url.pathname.endsWith('/style.css')) {
    event.respondWith(
      fetch(request).then(response => {
        if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone())).catch(() => {});
        return response;
      }).catch(() => caches.match(request))
    );
    return;
  }
  event.respondWith(caches.match(request).then(cached => cached || fetch(request)));
});
