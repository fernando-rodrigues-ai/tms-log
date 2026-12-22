// Service worker: guarda o app no aparelho para abrir mesmo sem internet.
// Dados (Supabase) NUNCA são guardados aqui: sempre vão pela rede.
const CACHE = 'patio-v2'
const BASE = ['/', '/index.html', '/manifest.webmanifest', '/icone.svg', '/logo.png']

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await cache.addAll(BASE)
    // também guarda os arquivos JS/CSS citados no index.html
    const html = await (await cache.match('/index.html')).text()
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
    await cache.addAll(assets)
  })())
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k)
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return // Supabase e outros: só rede

  // Páginas: tenta a rede (versão nova); sem sinal, usa a guardada.
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const r = await fetch(req)
        const cache = await caches.open(CACHE)
        await cache.put('/index.html', r.clone())
        return r
      } catch {
        return (await caches.match('/index.html')) ?? Response.error()
      }
    })())
    return
  }

  // Arquivos com hash no nome (/assets/...): nunca mudam, então cache primeiro.
  if (url.pathname.startsWith('/assets/') || BASE.includes(url.pathname)) {
    e.respondWith((async () => {
      const salvo = await caches.match(req)
      if (salvo) return salvo
      const r = await fetch(req)
      if (r.ok) (await caches.open(CACHE)).put(req, r.clone())
      return r
    })())
  }
})
