// A waiting build must never overwrite the active build's offline shell.
const prefix = 'accounting-book-shell-'
const cacheName = prefix + __APP_INFO__.build
const assets = new Map(self.__WB_MANIFEST.map(entry => [
  new URL(entry.url, self.location.href).pathname, entry.revision,
]))
const revisionsKey = '/.offline-revisions.json'
const pendingKey = '/.install-pending'
const maxDownloads = 4
const observers = new Set()
let completed = 0
let retrying = 0

function report(port) {
  port.postMessage({ build: __APP_INFO__.build, completed, total: assets.size, retrying })
}

async function previousShell() {
  const names = (await caches.keys()).filter(key => key.startsWith(prefix) && key !== cacheName).sort().reverse()
  let previous
  for (const name of names) {
    const cache = await caches.open(name)
    // A superseded, unfinished install was never active. Keep completed shells for older tabs.
    if (await cache.match(pendingKey)) {
      await caches.delete(name)
    } else if (!previous) {
      const metadata = await cache.match(revisionsKey)
      previous = { cache, revisions: metadata ? await metadata.json() : {} }
    }
  }
  return previous
}

async function reuseAsset(cache, path, revision, previous) {
  // Always verify the current deployment's HTML. Other entries are scoped to this exact build.
  if (path === '/index.html') return false
  if (await cache.match(path)) return true
  // Vite fingerprints bundles. Public files with stable names need an exact revision match.
  const fingerprinted = revision === null && /^\/assets\/.+-[\w-]{8}\.(js|css)$/.test(path)
  if (previous && (fingerprinted || (revision && previous.revisions[path] === revision))) {
    const cached = await previous.cache.match(path).catch(() => undefined)
    if (cached) {
      await cache.put(path, cached)
      return true
    }
  }
  return false
}

async function download(cache, path, attempt, deadline) {
  const remaining = deadline - Date.now()
  if (remaining <= 0) throw new Error('下载超时')
  const controller = new AbortController()
  let timeout = setTimeout(() => controller.abort(), Math.min(remaining, attempt ? 30000 : 12000))
  try {
    const response = await fetch(path === '/index.html' ? '/' : path, { cache: 'no-store', signal: controller.signal })
    if (!response.ok || response.redirected) throw new Error('资源加载失败 ' + path)
    // A slow but active transfer gets longer than a request stalled before its headers.
    clearTimeout(timeout)
    timeout = setTimeout(() => controller.abort(), Math.min(deadline - Date.now(), 30000))
    if (path === '/index.html') {
      const html = await response.clone().text()
      if (!html.includes('name="app-build" content="' + __APP_INFO__.build + '"')) throw new Error('页面与构建不一致')
    } else if (response.headers.get('content-type')?.includes('text/html')) {
      throw new Error('资源被重定向到首页 ' + path)
    }
    await cache.put(path, response)
  } finally {
    clearTimeout(timeout)
  }
}

async function openStagingCache() {
  if (await caches.has(cacheName)) {
    const existing = await caches.open(cacheName)
    if ((await existing.keys()).length) return existing
    // After WebKit discards an interrupted install, its empty cache can lose subsequent writes.
    await caches.delete(cacheName)
  }
  return caches.open(cacheName)
}

async function install() {
  const deadline = Date.now() + 55000
  const cache = await openStagingCache()
  const previous = await previousShell().catch(() => undefined)
  // Failed installs retain only fully written files for the next attempt at this build.
  await cache.put(pendingKey, new Response('pending'))
  const missing = new Set(assets.keys())
  function finish(path) {
    missing.delete(path)
    completed++
    observers.forEach(report)
  }
  try {
    async function reuseMissing() {
      await Promise.all([...missing].map(async path => {
        if (await reuseAsset(cache, path, assets.get(path), previous)) finish(path)
      }))
    }
    await reuseMissing()
    for (const [attempt, delay] of [0, 500, 1500].entries()) {
      if (!missing.size || Date.now() + delay >= deadline) break
      retrying = attempt
      if (delay) {
        observers.forEach(report)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
      const queue = [...missing].values()
      async function consume() {
        for (const path of queue) {
          if (Date.now() >= deadline) return
          try {
            await download(cache, path, attempt, deadline)
            finish(path)
          } catch (error) {
            if (error.name === 'QuotaExceededError') throw error
            // Leave only this file in the queue for the next pass.
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(maxDownloads, missing.size) }, consume))
      // WebKit may evict already-written entries while the last request is stalled.
      // Verify actual cache contents before offering an offline update.
      const saved = new Set((await cache.keys()).map(request => new URL(request.url).pathname))
      for (const path of assets.keys()) {
        if (!saved.has(path)) missing.add(path)
      }
      if (completed !== assets.size - missing.size) {
        completed = assets.size - missing.size
        if (!saved.has(pendingKey)) await cache.put(pendingKey, new Response('pending'))
        await reuseMissing()
      }
    }
    if (missing.size) throw new Error('部分更新文件未下载完成')
    await cache.put(revisionsKey, new Response(JSON.stringify(Object.fromEntries(assets))))
    await cache.delete(pendingKey)
  } catch (error) {
    // Partial downloads must not permanently consume the last available storage.
    if (error.name === 'QuotaExceededError') await caches.delete(cacheName)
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
