/**
 * NewsScope — Service Worker PWA (v2.0.0)
 * Stratégie :
 * - Network-First pour /api/gdelt (jamais servi depuis le cache statique SPA)
 * - Cache-First avec mise à jour réseau en arrière-plan pour les assets statiques same-origin
 * - Fallback offline propre pour navigations et réponses 503 explicites pour ressources manquantes
 */

const CACHE_NAME = 'newsscope-static-v2.0.0';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/icon.svg',
  '/icon-maskable.svg',
  '/manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Appels API GDELT ou proxy /api/gdelt : strictement réseau (réponse JSON 503 si hors-ligne)
  if (url.pathname.startsWith('/api/') || url.hostname.includes('gdeltproject.org')) {
    event.respondWith(
      fetch(request).catch(() => {
        return new Response(
          JSON.stringify({
            error: 'Connectivité réseau indisponible. Basculez en mode hors-ligne pour consulter vos archives et le cache local IndexedDB.',
            offline: true,
          }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
          }
        );
      })
    );
    return;
  }

  // Navigations SPA : Network-First avec repli sur index.html mis en cache
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cachedIndex = await caches.match('/index.html');
          return (
            cachedIndex ||
            new Response('NewsScope hors-ligne : page non disponible en cache.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          );
        })
    );
    return;
  }

  // Assets statiques same-origin (bundles Vite /assets/*, icônes, manifest) : Cache-First avec remplissage
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(request)
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            url.origin === self.location.origin
          ) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(() => {
          return new Response('', { status: 503, statusText: 'Offline' });
        });
    })
  );
});
