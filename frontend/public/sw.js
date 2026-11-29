// PUBLIQ Progressive Web App - Service Worker v2.1
const CACHE_VERSION = 'publiq-v2.1';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const DYNAMIC_CACHE = `${CACHE_VERSION}-dynamic`;
const CATALOG_CACHE = `${CACHE_VERSION}-catalog`;

const PRECACHE_ASSETS = [
  '/',
  '/manifest.json',
  '/favicon.ico',
  '/icon.png',
  '/logo-badge.png',
  '/logo.png',
  '/offline',
  '/menu',
  '/cart'
];

// Install Event: precache core shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS).catch((err) => {
        console.warn('[SW] Pre-caching warning:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

// Activate Event: clean up obsolete caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (!key.startsWith(CACHE_VERSION)) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch Event Strategy
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Bypass non-GET requests (POST, PUT, DELETE must be handled by client sync engine)
  if (request.method !== 'GET') {
    return;
  }

  // Bypass chrome-extension or external analytics
  if (!url.protocol.startsWith('http')) {
    return;
  }

  // 1. Static Next.js assets & public images: Cache-First, fallback to network
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/images/') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.jpg') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.ico')
  ) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        if (cachedResponse) return cachedResponse;
        return fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // 2. Read-only API Catalog Endpoints (/api/v1/menu, /api/v1/categories, /restaurant, /outlets)
  // Network-First with Cache Fallback for instant offline resilience
  if (
    url.pathname.includes('/api/v1/menu') ||
    url.pathname.includes('/api/v1/categories') ||
    url.pathname.includes('/api/v1/restaurant') ||
    url.pathname.includes('/api/v1/outlets')
  ) {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CATALOG_CACHE).then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        })
        .catch(() => {
          return caches.match(request).then((cachedResponse) => {
            if (cachedResponse) {
              return cachedResponse;
            }
            return new Response(JSON.stringify({ offline: true, error: "Network unavailable. Serving offline catalog." }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' }
            });
          });
        })
    );
    return;
  }

  // 3. Navigation (HTML pages): Network-First, fallback to Cache, then /offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(DYNAMIC_CACHE).then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cachedPage = await caches.match(request);
          if (cachedPage) return cachedPage;
          const offlineFallback = await caches.match('/offline');
          if (offlineFallback) return offlineFallback;
          return new Response(
            '<!DOCTYPE html><html><head><title>PUBLIQ Offline</title></head><body><h1>PUBLIQ Offline</h1><p>You are currently offline. Please reconnect to continue.</p></body></html>',
            { headers: { 'Content-Type': 'text/html' } }
          );
        })
    );
    return;
  }

  // 4. Default fetch
  event.respondWith(
    caches.match(request).then((cached) => {
      return cached || fetch(request).catch(() => {
        // Return null/empty if offline
        return new Response('', { status: 408, statusText: 'Request timed out or offline' });
      });
    })
  );
});
