// Keeps a complete copy of the game, so that it starts without internet. The build fills in both constants.
const VERSION = '__VERSION__', FILES = [/* __FILES__ */]
const NAME = `lowcam-${VERSION}`

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('lowcam-') && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || /\/(api|matchmake)\//.test(u.pathname)) return
  if (e.request.mode === 'navigate') {
    // The page itself: newest version when online, the stored one otherwise
    e.respondWith(fetch(e.request).catch(async () => (await (await caches.open(NAME)).match('./', { ignoreVary: true })) ?? Response.error()))
    return
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((r) => r ?? fetch(e.request)))
})
