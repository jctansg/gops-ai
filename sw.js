/**
 * Service worker for GOPS AI.
 *
 * The app shell (HTML pages, CSS, both ES modules, icon and social image) is
 * cached so a page opened once keeps working offline. Model calls are left
 * alone: they carry the player's own key and go straight to the configured
 * endpoint. POST requests are never cached for the same reason.
 */
const CACHE = 'gops-ai-v1';

/** CDN hosts whose files are versioned and safe to cache aggressively. */
const CDN_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  // POST/PUT can carry user data and cannot be replayed from a cache.
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(
      caches.match(request).then(hit => hit || fetch(request).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return res;
      }))
    );
    return;
  }

  if (url.origin === location.origin) {
    // Network-first so a republished page picks up fresh code immediately,
    // with the cache only as an offline fallback.
    event.respondWith(
      fetch(request).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return res;
      }).catch(() => caches.match(request).then(hit => hit || Response.error()))
    );
  }
});
