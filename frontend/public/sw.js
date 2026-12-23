// Offline support: app shell + assets cache-first, API GETs network-first with cached fallback.
const CACHE = 'meet-dashboard-v1'

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icon-192.png'])))
  self.skipWaiting()
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))))
  self.clients.claim()
})

const networkFirst = (req, fallbackKey) => fetch(req).then((res) => {
  if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(fallbackKey ?? req, copy)) }
  return res
}).catch(() => caches.match(fallbackKey ?? req).then((r) => r ?? Response.error()))

self.addEventListener('fetch', (e) => {
  const { request: req } = e
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== location.origin) return
  if (url.pathname.startsWith('/api/')) return e.respondWith(networkFirst(req))
  if (req.mode === 'navigate') return e.respondWith(networkFirst(req, '/'))          // any tab URL → app shell
  if (url.pathname.startsWith('/assets/')) // hashed files never change
    return e.respondWith(caches.match(req).then((r) => r ?? fetch(req).then((res) => { const c = res.clone(); caches.open(CACHE).then((k) => k.put(req, c)); return res })))
})
