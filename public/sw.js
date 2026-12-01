// Minimal service worker to enable PWA desktop/mobile installation without stale caching
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // Network-first pass-through so POS data and updates are always live
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request));
});
