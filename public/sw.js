/* NUTRIX Service Worker — shell em cache para abertura instantânea e uso offline */
const CACHE_NAME = 'nutrix-shell-v2'
const CORE_PAGES = ['/', '/dashboard', '/diario']
const STATIC_ASSETS = [
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon.svg',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled([...CORE_PAGES, ...STATIC_ASSETS].map((url) => cache.add(url)))
    }),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))),
  )
  self.clients.claim()
})

async function cacheNavigation(request, url) {
  const cache = await caches.open(CACHE_NAME)
  const cacheKey = new Request(url.origin + url.pathname)
  const cached = await cache.match(cacheKey)
  const network = fetch(request)
    .then((res) => {
      if (res && res.ok && !res.redirected) cache.put(cacheKey, res.clone())
      return res
    })
    .catch(() => null)
  if (cached) {
    // Stale-while-revalidate: entrega o shell na hora e atualiza em segundo plano.
    return { response: cached, revalidate: network }
  }
  const fresh = await network
  if (fresh) return { response: fresh, revalidate: Promise.resolve(null) }
  const fallback = (await cache.match('/dashboard')) || (await cache.match('/'))
  return { response: fallback || Response.error(), revalidate: Promise.resolve(null) }
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return

  // Nunca cachear respostas privadas da API (privacidade e dados sempre frescos)
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(event.request))
    return
  }

  if (event.request.mode === 'navigate') {
    // /start é um redirect curto do servidor; se estiver offline, abre o shell em cache.
    if (url.pathname === '/start') {
      event.respondWith(
        fetch(event.request).catch(async () => {
          const cache = await caches.open(CACHE_NAME)
          return (await cache.match('/dashboard')) || (await cache.match('/')) || Response.error()
        }),
      )
      return
    }
    const work = cacheNavigation(event.request, url)
    event.respondWith(work.then((r) => r.response))
    event.waitUntil(work.then((r) => r.revalidate).catch(() => null))
    return
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached
      return fetch(event.request).then((res) => {
        if (res.ok && (url.pathname.startsWith('/icons') || url.pathname.startsWith('/_next/static'))) {
          const copy = res.clone()
          caches.open(CACHE_NAME).then((c) => c.put(event.request, copy))
        }
        return res
      })
    }),
  )
})
