const CACHE_NAME = 'legalplay-shell-v2';
const APP_SHELL = [
  '/',
  '/index.html',
  '/styles.css',
  '/app.js',
  '/question-bank.json',
  '/app.webmanifest',
  '/images/legalplay-icon.svg',
  '/images/legalplay-icon-192.png',
  '/images/legalplay-icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/socket.io/') || url.pathname === '/supabase-config.js' || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put('/index.html', copy));
      return response;
    }).catch(async () => (await caches.match('/index.html')) || Response.error()));
    return;
  }

  if (url.pathname === '/app.js' || url.pathname === '/styles.css' || url.pathname === '/question-bank.json') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cacheKey = `${url.origin}${url.pathname}`;
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(cacheKey, response.clone());
        return response;
      } catch {
        return (await cache.match(cacheKey)) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cacheKey = `${url.origin}${url.pathname}`;
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && url.pathname.startsWith('/images/')) {
      await cache.put(cacheKey, response.clone());
    }
    return response;
  })());
});
