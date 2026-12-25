import { useSyncExternalStore } from 'react'
import { buildInfo } from './releaseInfo'

type Build = typeof __APP_INFO__
type Status = 'idle' | 'checking' | 'slow' | 'current' | 'found' | 'downloading' | 'ready' | 'updating' | 'failed' | 'unavailable'
type Progress = { completed: number; total: number; retrying?: number }
type Snapshot = { status: Status; ready?: Build; available?: Build; progress?: Progress; showPrompt: boolean }
const interval = 5 * 60_000
const dismissedKey = 'accounting-book-deferred-build'

function withTimeout<T>(work: Promise<T>, ms: number) {
  let timer: number
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error('检查更新超时')), ms)
  })
  return Promise.race([work, timeout]).finally(() => window.clearTimeout(timer))
}

async function latestBuild(): Promise<Build> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 8000)
  try {
    const response = await fetch('/version.json?t=' + Date.now(), { cache: 'no-store', signal: controller.signal })
    if (!response.ok) throw new Error('无法读取版本')
    const info = await response.json()
    if (!/^\d{17}$/.test(info?.build) || !/^\d+\.\d+\.\d+$/.test(info?.version) ||
      new Date(info.updatedAt).toISOString().replace(/\D/g, '') !== info.build) throw new Error('版本信息无效')
    return info
  } finally {
    clearTimeout(timer)
  }
}

async function workerBuild(worker: ServiceWorker) {
  const channel = new MessageChannel()
  try {
    return await withTimeout(new Promise<string>(resolve => {
      channel.port1.onmessage = event => resolve(event.data?.build)
      worker.postMessage({ type: 'GET_BUILD' }, [channel.port2])
    }), 4000)
  } finally {
    channel.port1.close()
  }
}

async function waitFor(worker: ServiceWorker, activation: boolean) {
  let inspect: () => void
  const complete = new Promise<void>((resolve, reject) => {
    inspect = () => {
      if (worker.state === 'redundant') reject(new Error('安装失败'))
      if (activation ? worker.state === 'activated' && navigator.serviceWorker.controller === worker
        : worker.state === 'installed' || worker.state === 'activated') resolve()
    }
    worker.addEventListener('statechange', inspect)
    navigator.serviceWorker.addEventListener('controllerchange', inspect)
    inspect()
  })
  try {
    await withTimeout(complete, activation ? 15_000 : 60_000)
  } finally {
    worker.removeEventListener('statechange', inspect!)
    navigator.serviceWorker.removeEventListener('controllerchange', inspect!)
  }
}

async function followInstall(worker: ServiceWorker, info: Build, report: (progress: Progress) => void) {
  const channel = new MessageChannel()
  channel.port1.onmessage = ({ data }) => {
    if (data?.build !== info.build) return
    const { completed, total, retrying } = data
    if (Number.isInteger(total) && total > 0 && Number.isInteger(completed) && completed >= 0 && completed <= total) {
      report({ completed, total, retrying: Number.isInteger(retrying) && retrying > 0 ? retrying : undefined })
    }
  }
  try {
    if (worker.state === 'installing') {
      worker.postMessage({ type: 'WATCH_INSTALL' }, [channel.port2])
    }
    await waitFor(worker, false)
    if (await workerBuild(worker) !== info.build) throw new Error('构建不同步')
  } finally {
    channel.port1.close()
  }
}

// Only swap the page from a read-only screen. Re-check after activation in case
// the user started editing while the worker was taking control.
export function isUpdatePage(pathname: string) {
  return ['/', '/settings', '/stats'].includes(pathname)
}

export function canReload() {
  return isUpdatePage(location.pathname) &&
    !document.querySelector('[role="dialog"], [data-update-blocked="true"], textarea, [contenteditable="true"]')
}

export function createUpdates(reload = () => location.reload()) {
  let state: Snapshot = { status: 'idle', showPrompt: false }
  const listeners = new Set<() => void>()
  function publish(next: Snapshot) {
    state = next
    listeners.forEach(listener => listener())
  }
  let registration: ServiceWorkerRegistration | undefined
  let registering: Promise<ServiceWorkerRegistration> | undefined
  let candidate: ServiceWorker | undefined
  let running = false
  let checking = false
  let generation = 0
  let requested = false
  let retry: number | undefined
  let offlineRetry: number | undefined
  // Some WebKit sessions drop a failed worker's in-memory cache when its last handle closes.
  // Keep the current build's staging cache reachable from the page until success or replacement.
  let staging: { build: string; cache: Promise<Cache | undefined> } | undefined
  let lastCheck = -Infinity
  let delay = 15_000
  let deferred: string | null = null
  try { deferred = localStorage.getItem(dismissedKey) } catch { /* Private browsing. */ }

  function fail(available?: Build) {
    const progress = available && state.available?.build === available.build ? state.progress : undefined
    publish({ status: 'failed', available, progress, showPrompt: false })
    clearTimeout(retry)
    if (running) retry = window.setTimeout(automatic, delay)
    delay = Math.min(interval, delay * 2)
  }

  function onUpdateFound() {
    if (registration?.active) automatic()
  }

  async function findRegistration() {
    const service = navigator.serviceWorker
    const existing = await service.getRegistration('/')
    if (existing?.active && existing.active.scriptURL === new URL('/sw.js', location.href).href) return existing
    return service.register('/sw.js', { updateViaCache: 'none' })
  }

  async function register() {
    if (registration) return registration
    registering ??= withTimeout(findRegistration(), 20_000)
      .finally(() => { registering = undefined })
    const result = await registering
    if (running) {
      registration = result
      registration.addEventListener('updatefound', onUpdateFound)
    }
    return result
  }

  // A first install may still be caching files long after the version check has finished.
  async function ensureOffline() {
    try {
      const reg = await register()
      if (reg.active || reg.waiting) return
      if (reg.installing) await waitFor(reg.installing, false)
      else throw new Error('离线安装尚未完成')
    } catch {
      if (!running || registration?.active) return
      registration?.removeEventListener('updatefound', onUpdateFound)
      registration = undefined
      offlineRetry = window.setTimeout(ensureOffline, 30_000)
    }
  }

  async function prepare(info: Build, attempt: number) {
    const valid = () => running && generation === attempt
    try {
      const reg = await register()
      if (!valid()) return
      let worker = reg.installing
      if (!worker && reg.waiting && await workerBuild(reg.waiting) === info.build) worker = reg.waiting
      if (!worker && reg.active && await workerBuild(reg.active) === info.build) worker = reg.active
      if (!worker) {
        await withTimeout(reg.update(), 30_000)
        worker = reg.installing ?? reg.waiting ?? reg.active
      }
      if (!worker || !valid()) throw new Error('更新尚未就绪')
      if (worker.state === 'installing') {
        publish({ status: 'downloading', available: info, showPrompt: false })
      }
      await followInstall(worker, info, progress => {
        if (!valid() || state.status !== 'downloading') return
        if (progress.completed && staging?.build !== info.build && window.caches) {
          staging = {
            build: info.build,
            cache: caches.open('accounting-book-shell-' + info.build).catch(() => undefined),
          }
        }
        publish({ ...state, progress })
      })
      if (!valid()) return
      staging = undefined
      candidate = worker
      publish({ status: 'ready', ready: info, showPrompt: requested || deferred !== info.build })
      delay = 15_000
    } catch {
      if (valid()) fail(info)
    } finally {
      if (valid()) requested = false
    }
  }

  async function check(manual = false) {
    if (!running || state.status === 'updating') return
    if (manual && state.ready && candidate && candidate.state !== 'redundant') {
      publish({ ...state, showPrompt: true })
      return
    }
    requested ||= manual
    if (checking || state.status === 'found' || state.status === 'downloading') return
    checking = true
    lastCheck = Date.now()
    const attempt = generation
    clearTimeout(retry)
    if (!state.ready) publish({ status: 'checking', showPrompt: false })
    const slow = window.setTimeout(() => {
      if (running && attempt === generation && state.status === 'checking') {
        publish({ status: 'slow', showPrompt: false })
      }
    }, 2500)
    try {
      const info = await latestBuild()
      if (!running || attempt !== generation) return
      if (info.build === buildInfo.build) {
        staging = undefined
        publish({ status: 'current', showPrompt: false })
        delay = 15_000
      } else if (state.ready?.build === info.build && candidate && candidate.state !== 'redundant') {
        delay = 15_000
      } else {
        publish({ status: 'found', available: info, showPrompt: false })
        void prepare(info, attempt)
      }
    } catch {
      if (running && attempt === generation && !state.ready) fail()
    } finally {
      clearTimeout(slow)
      if (attempt === generation) {
        checking = false
        if (!state.available) requested = false
      }
    }
  }

  function automatic(event?: Event) {
    // iOS can deliver several foreground events for the same return to the app.
    const elapsed = Date.now() - lastCheck
    if (event && event.type !== 'online' && elapsed >= 0 && elapsed < 1500) return
    if (document.visibilityState !== 'hidden') void check()
  }

  function start() {
    if (import.meta.env.MODE === 'android' || import.meta.env.MODE === 'development' || !navigator.serviceWorker) {
      publish({ status: 'unavailable', showPrompt: false })
      return
    }
    running = true
    const events = ['focus', 'pageshow', 'online']
    for (const event of events) window.addEventListener(event, automatic)
    document.addEventListener('visibilitychange', automatic)
    navigator.serviceWorker.addEventListener('controllerchange', automatic)
    const timer = window.setInterval(automatic, interval)
    automatic()
    void ensureOffline()
    return () => {
      running = false
      generation++
      checking = requested = false
      if (!state.ready) state = { status: 'idle', showPrompt: false }
      clearInterval(timer)
      clearTimeout(retry)
      clearTimeout(offlineRetry)
      for (const event of events) window.removeEventListener(event, automatic)
      document.removeEventListener('visibilitychange', automatic)
      navigator.serviceWorker.removeEventListener('controllerchange', automatic)
      registration?.removeEventListener('updatefound', onUpdateFound)
      registration = undefined
      staging = undefined
    }
  }

  function later() {
    if (!state.ready || state.status === 'updating') return
    deferred = state.ready.build
    try { localStorage.setItem(dismissedKey, deferred) } catch { /* Keep in memory. */ }
    publish({ ...state, showPrompt: false })
  }

  async function apply() {
    if (!candidate || state.status !== 'ready' || !state.ready || !canReload()) return
    const worker = candidate
    const ready = state.ready
    generation++
    checking = requested = false
    publish({ status: 'updating', ready, showPrompt: true })
    try {
      if (worker.state === 'installed') worker.postMessage({ type: 'SKIP_WAITING', build: ready.build })
      await waitFor(worker, true)
      if (canReload()) reload()
      else publish({ status: 'ready', ready, showPrompt: true })
    } catch {
      fail()
    }
  }

  return {
    start, check, apply, later,
    snapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}

export const updates = createUpdates()
export function useUpdates() {
  return useSyncExternalStore(updates.subscribe, updates.snapshot)
}
