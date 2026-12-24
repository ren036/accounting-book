import { useSyncExternalStore } from 'react'

type Build = typeof __APP_INFO__
type Status = 'idle' | 'checking' | 'current' | 'ready' | 'updating' | 'failed' | 'unavailable'
type Snapshot = { status: Status; ready?: Build; showPrompt: boolean }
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
  const timer = window.setTimeout(() => controller.abort(), 15_000)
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
  let candidate: ServiceWorker | undefined
  let running = false
  let checking = false
  let generation = 0
  let requested = false
  let retry: number | undefined
  let delay = 15_000
  let deferred: string | null = null
  try { deferred = localStorage.getItem(dismissedKey) } catch { /* Private browsing. */ }

  function fail() {
    publish({ status: 'failed', showPrompt: false })
    clearTimeout(retry)
    if (running) retry = window.setTimeout(automatic, delay)
    delay = Math.min(interval, delay * 2)
  }

  async function check(manual = false) {
    if (!running || state.status === 'updating') return
    requested ||= manual
    if (checking) return
    checking = true
    const attempt = generation
    clearTimeout(retry)
    if (!state.ready) publish({ status: 'checking', showPrompt: false })
    try {
      if (!registration) {
        registration = await withTimeout(navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }), 20_000)
        if (!running) return
        registration.addEventListener('updatefound', automatic)
      }
      const info = await latestBuild()
      if (!running || attempt !== generation) return
      if (info.build === __APP_INFO__.build) {
        if (!registration.active && registration.installing) await waitFor(registration.installing, false)
        if (!registration.active && !registration.waiting) throw new Error('离线安装尚未完成')
        publish({ status: 'current', showPrompt: false })
      } else {
        // A different tab may have already activated this build.
        const active = registration.active
        let worker = active && await workerBuild(active) === info.build ? active : undefined
        if (!worker) {
          if (!registration.installing && (!registration.waiting || await workerBuild(registration.waiting) !== info.build)) {
            await withTimeout(registration.update(), 30_000)
          }
          worker = registration.installing ?? registration.waiting ?? registration.active ?? undefined
          if (!worker) throw new Error('更新尚未就绪')
          await waitFor(worker, false)
          if (await workerBuild(worker) !== info.build) throw new Error('构建不同步')
        }
        if (!running || attempt !== generation) return
        candidate = worker
        publish({ status: 'ready', ready: info, showPrompt: requested || deferred !== info.build || (state.showPrompt && state.ready?.build === info.build) })
      }
      delay = 15_000
    } catch {
      if (registration && !registration.active) {
        registration.removeEventListener('updatefound', automatic)
        registration = undefined
      }
      if (running && attempt === generation) fail()
    } finally {
      checking = false
      requested = false
    }
  }

  function automatic() {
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
    return () => {
      running = false
      clearInterval(timer)
      clearTimeout(retry)
      for (const event of events) window.removeEventListener(event, automatic)
      document.removeEventListener('visibilitychange', automatic)
      navigator.serviceWorker.removeEventListener('controllerchange', automatic)
      registration?.removeEventListener('updatefound', automatic)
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
