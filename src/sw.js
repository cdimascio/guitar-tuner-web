// The production build fills these values after rendering all guide pages.
const files = __PRECACHE__;
const prefix = 'stringline-tuner-';
const cacheName = prefix + '__VERSION__';

self.addEventListener('install', event => {
  // Reject partial or mixed deployments. The previous worker stays active.
  const requests = Object.entries(files).map(([path, integrity]) =>
    new Request(path, { cache: 'reload', integrity }));
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(requests)));
});

// Let open tuners finish their session before replacing the active worker.
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = url.pathname;
  if (!Object.hasOwn(files, path)) {
    // Keep the same canonical paths as the edge router, including offline.
    const canonical = path.replace(/\/index\.html$|\/?$/, '/');
    if (request.mode === 'navigate' && Object.hasOwn(files, canonical)) {
      event.respondWith(Response.redirect(url.origin + canonical + url.search, 301));
    }
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(path) || fetch(request);
  })());
});
