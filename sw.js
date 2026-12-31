const CACHE_NAME = 'teleios-shell-v368';
const BIBLE_ART_CACHE = 'teleios-bible-art-v2';
const BIBLE_ART_MAX_ENTRIES = 150;
const BIBLE_ART_PUBLIC_PREFIX = '/storage/v1/object/public/bible-art/';
const APP_SHELL = [
  './',
  './index.html',
  './style.css',
  './app.bundle.js',
  './tabs.js',
  './tabs.css',
  './manifest.webmanifest',
  './assets/fonts/atkinson-next-latin-ext-italic.woff2',
  './assets/fonts/atkinson-next-latin-ext-normal.woff2',
  './assets/fonts/atkinson-next-latin-italic.woff2',
  './assets/fonts/atkinson-next-latin-normal.woff2',
  './assets/fonts/gentium-plus-greek-400-normal.woff2',
  './assets/fonts/gentium-plus-greek-ext-400-normal.woff2',
  './assets/fonts/libre-baskerville-latin-400-italic.woff2',
  './assets/fonts/libre-baskerville-latin-400-normal.woff2',
  './assets/fonts/libre-baskerville-latin-700-italic.woff2',
  './assets/fonts/libre-baskerville-latin-700-normal.woff2',
  './assets/fonts/lora-latin-400-italic.woff2',
  './assets/fonts/lora-latin-400-normal.woff2',
  './assets/fonts/lora-latin-700-italic.woff2',
  './assets/fonts/lora-latin-700-normal.woff2',
  './assets/fonts/noto-sans-greek-ext.woff2',
  './assets/fonts/noto-sans-greek.woff2',
  './assets/fonts/noto-sans-translit-italic.woff2',
  './assets/fonts/noto-sans-translit-normal.woff2',
  './assets/fonts/noto-serif-hebrew.woff2',
  './assets/fonts/poppins-latin-400-italic.woff2',
  './assets/fonts/poppins-latin-400-normal.woff2',
  './assets/fonts/poppins-latin-700-italic.woff2',
  './assets/fonts/poppins-latin-700-normal.woff2',
  './assets/teleios-icon.png',
  './assets/teleios-abertura.mp3',
  './assets/teleios-taskbar-32.png',
  './assets/teleios-taskbar-180.png',
  './assets/teleios-taskbar-192.png',
  './assets/teleios-taskbar-256.png',
  './assets/teleios-taskbar-512.png',
  './assets/teleios-taskbar-maskable-512.png',
  './assets/teleios-app-180.png',
  './assets/teleios-app-192.png',
  './assets/teleios-app-512.png',
  './assets/teleios-maskable-512.png',
  './assets/teleios-pwa.svg'
];
const SHELL_PATHNAMES = new Set(APP_SHELL.map(path => new URL(path, self.location.href).pathname));
const NETWORK_FIRST_PATHS = ['/app.bundle.js', '/style.css', '/tabs.js', '/tabs.css', '/manifest.webmanifest'];

async function trimBibleArtCache(cache) {
  try {
    const keys = await cache.keys();
    const excess = keys.length - BIBLE_ART_MAX_ENTRIES;
    if (excess > 0) {
      await Promise.all(keys.slice(0, excess).map(key => cache.delete(key)));
    }
  } catch {}
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.allSettled(APP_SHELL.map(asset => {
        const isMutable = asset === './' || asset === './index.html' || NETWORK_FIRST_PATHS.some(suffix => asset.endsWith(suffix));
        if (!isMutable) return cache.add(asset);
        return fetch(new Request(asset, { cache: 'no-cache' })).then(response => {
          if (response.ok) return cache.put(asset, response);
        });
      }))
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
            .filter(key =>
              (key.startsWith('teleios-shell-') && key !== CACHE_NAME) ||
              (key.startsWith('teleios-bible-art-') && key !== BIBLE_ART_CACHE)
            )
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET') return;

  // On-demand cache for Bible backdrop art hosted in Supabase Storage
  if (url.pathname.includes(BIBLE_ART_PUBLIC_PREFIX)) {
    if (url.pathname.endsWith('/catalog.json')) {
      event.respondWith(
        caches.open(CACHE_NAME).then(cache =>
          cache.match(request).then(cached => {
            const networkFetch = fetch(request)
              .then(response => {
                if (response.ok) cache.put(request, response.clone()).catch(() => {});
                return response;
              })
              .catch(() => cached);
            return cached || networkFetch;
          })
        )
      );
      return;
    }
    if (url.pathname.toLowerCase().endsWith('.webp')) {
      event.respondWith(
        caches.open(BIBLE_ART_CACHE).then(cache =>
          cache.match(request).then(cached => {
            if (cached) return cached;
            return fetch(request).then(response => {
              if (response.ok) {
                cache.put(request, response.clone()).then(() => trimBibleArtCache(cache)).catch(() => {});
              }
              return response;
            });
          })
        )
      );
      return;
    }
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/auth-callback.html') || url.pathname.includes('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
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

  // As tabelas de pares do original são grandes: entram no cache só quando alguém as usa.
  if (!SHELL_PATHNAMES.has(url.pathname) && !url.pathname.includes('/assets/original-alignment/')) return;

  if (NETWORK_FIRST_PATHS.some(suffix => url.pathname.endsWith(suffix))) {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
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
