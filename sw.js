const CACHE_NAME = 'teleios-shell-v7';
const APP_SHELL = [
  './',
  './index.html',
  './style.css?v=20261208-12',
  './app.bundle.js?v=20261208-10',
  './manifest.webmanifest',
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

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('./index.html')));
    return;
  }

  if (!APP_SHELL.some(path => new URL(path, self.location.href).pathname === url.pathname)) return;
  event.respondWith(caches.match(request, {ignoreSearch: true}).then(cached => cached || fetch(request)));
});
