// A waiting build must never overwrite the active build's offline shell.
const prefix = 'accounting-book-shell-'
const cacheName = prefix + __APP_INFO__.build
const assets = new Map(self.__WB_MANIFEST.map(entry => [
  new URL(entry.url, self.location.href).pathname, entry.revision,
]))
const revisionsKey = '/.offline-revisions.json'
const observers = new Set()
let completed = 0

function report(port) {
  port.postMessage({ build: __APP_INFO__.build, completed, total: assets.size })
}

async function previousShell() {
  const names = (await caches.keys()).filter(key => key.startsWith(prefix) && key !== cacheName)
  const name = names.sort().pop()
  if (!name) return
  const cache = await caches.open(name)
  const metadata = await cache.match(revisionsKey)
  const revisions = metadata ? await metadata.json() : {}
  return { cache, revisions }
}

async function loadAsset(path, revision, previous, signal) {
  // Vite fingerprints bundles. Public files with stable names need an exact revision match.
  const fingerprinted = revision === null && /^\/assets\/.+-[\w-]{8}\.(js|css)$/.test(path)
  if (previous && path !== '/index.html' &&
      (fingerprinted || (revision && previous.revisions[path] === revision))) {
    const cached = await previous.cache.match(path).catch(() => undefined)
    if (cached) return cached
  }
  return fetch(path === '/index.html' ? '/' : path, { cache: 'no-store', signal })
}

async function install() {
  const cache = await caches.open(cacheName)
  const previous = await previousShell().catch(() => undefined)
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 55000)
  const results = await Promise.allSettled([...assets].map(async ([path, revision]) => {
    const response = await loadAsset(path, revision, previous, controller.signal)
    if (!response.ok || response.redirected) throw new Error('资源加载失败 ' + path)
    if (path === '/index.html') {
      const html = await response.clone().text()
      if (!html.includes('name="app-build" content="' + __APP_INFO__.build + '"')) throw new Error('页面与构建不一致')
    } else if (response.headers.get('content-type')?.includes('text/html')) {
      throw new Error('资源被重定向到首页 ' + path)
    }
    await cache.put(path, response)
    completed++
    observers.forEach(report)
  }))
  clearTimeout(timeout)
  try {
    const failed = results.find(result => result.status === 'rejected')
    if (failed) throw failed.reason
    await cache.put(revisionsKey, new Response(JSON.stringify(Object.fromEntries(assets))))
  } catch (error) {
    await caches.delete(cacheName)
    throw error
  } finally {
    observers.forEach(port => port.close())
    observers.clear()
  }
}

self.addEventListener('install', event => event.waitUntil(install()))
self.addEventListener('message', event => {
  if (event.data?.type === 'WATCH_INSTALL' && event.ports[0]) {
    const port = event.ports[0]
    report(port)
    if (completed < assets.size) observers.add(port)
    else port.close()
  }
  if (event.data?.type === 'GET_BUILD') event.ports[0]?.postMessage(__APP_INFO__)
  // Older Workbox clients send SKIP_WAITING without a build number.
  if (event.data?.type === 'SKIP_WAITING' && (!event.data.build || event.data.build === __APP_INFO__.build)) {
    event.waitUntil(self.skipWaiting())
  }
})

self.addEventListener('activate', event => event.waitUntil((async () => {
  await self.clients.claim()
  // Other windows can still be running an earlier bundle with lazy-loaded pages.
  if ((await self.clients.matchAll()).length > 1) return
  const older = (await caches.keys()).filter(key => key.startsWith(prefix) && key < cacheName).sort()
  await Promise.all(older.slice(0, -1).map(key => caches.delete(key)))
})()))

self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/version.json') return
  const path = request.mode === 'navigate' ? '/index.html' : url.pathname
  const bundle = path.startsWith('/assets/')
  if (!assets.has(path) && !bundle) return
  event.respondWith((async () => {
    const cached = await caches.match(path, { cacheName })
    if (cached) return cached
    if (bundle) {
      const previous = await caches.match(path)
      if (previous) return previous
    }
    return fetch(request)
  })())
})
