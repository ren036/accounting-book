// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { canReload, createUpdates } from './updates'

let service: EventTarget & { register: ReturnType<typeof vi.fn>; getRegistration: ReturnType<typeof vi.fn>; controller?: EventTarget }
let getVersion: ReturnType<typeof vi.fn>
let stop: (() => void) | undefined
const next = { version: '1.1.0', build: '20300101000000000', updatedAt: '2030-01-01T00:00:00.000Z' }
const response = (value: typeof next) => ({ ok: true, json: async () => value })
const flush = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  history.replaceState(null, '', '/')
  const registration = Object.assign(new EventTarget(), { active: new EventTarget(), update: vi.fn() })
  service = Object.assign(new EventTarget(), { getRegistration: vi.fn(), register: vi.fn(async () => registration) })
  vi.stubGlobal('navigator', { serviceWorker: service })
  getVersion = vi.fn(async () => response(__APP_INFO__))
  vi.stubGlobal('fetch', getVersion)
  vi.stubGlobal('MessageChannel', class {
    port1 = { close() {}, onmessage: null }
    port2 = this.port1
  })
})

afterEach(() => {
  stop?.()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('PWA updates', () => {
  it('uses the installed worker without registering it again on every launch', async () => {
    const active = { scriptURL: new URL('/sw.js', location.href).href }
    service.getRegistration.mockResolvedValue(Object.assign(new EventTarget(), { active }))
    const app = createUpdates()
    stop = app.start()
    await flush()
    expect(app.snapshot().status).toBe('current')
    expect(service.getRegistration).toHaveBeenCalledWith('/')
    expect(service.register).not.toHaveBeenCalled()
  })

  it('answers version queries without waiting for registration or the initial offline install', async () => {
    service.register.mockReturnValue(new Promise(() => {}))
    const app = createUpdates()
    stop = app.start()
    await flush()
    expect(app.snapshot().status).toBe('current')
    await app.check(true)
    expect(getVersion).toHaveBeenCalledTimes(2)
    expect(app.snapshot().status).toBe('current')
    getVersion.mockResolvedValue(response(next))
    await app.check(true)
    expect(app.snapshot()).toMatchObject({ status: 'found', available: next, showPrompt: false })
    expect(service.register).toHaveBeenCalledTimes(1)
  })

  it('ends the spinner on a slow connection, coalesces checks and retries after a timeout', async () => {
    getVersion.mockImplementationOnce((_url, { signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(new Error('timeout')))
    }))
    const app = createUpdates()
    stop = app.start()
    await vi.advanceTimersByTimeAsync(2500)
    expect(app.snapshot().status).toBe('slow')
    await app.check(true)
    expect(getVersion).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(5500)
    expect(app.snapshot().status).toBe('failed')
    await vi.advanceTimersByTimeAsync(15000)
    expect(app.snapshot().status).toBe('current')
  })

  it('accepts progress only for the target build and retries an incomplete install without offering it', async () => {
    const open = vi.fn().mockResolvedValue({})
    vi.stubGlobal('caches', { open })
    const worker = Object.assign(new EventTarget(), {
      state: 'installing',
      postMessage: vi.fn((message, ports) => {
        if (message.type !== 'WATCH_INSTALL') return
        for (const data of [
          { build: next.build, completed: 2, total: 5 },
          { build: next.build, completed: 2, total: 5, retrying: 1 },
          { build: 'other', completed: 3, total: 5 },
          { build: next.build, completed: 6, total: 5 },
        ]) ports[0].onmessage({ data })
      }),
    })
    service.register.mockResolvedValue(Object.assign(new EventTarget(), { installing: worker, active: new EventTarget() }))
    getVersion.mockResolvedValueOnce(response(next))
    const app = createUpdates()
    stop = app.start()
    await flush()
    expect(app.snapshot()).toMatchObject({
      status: 'downloading', progress: { completed: 2, total: 5, retrying: 1 }, showPrompt: false,
    })
    expect(open).toHaveBeenCalledOnce()
    expect(open).toHaveBeenCalledWith('accounting-book-shell-' + next.build)
    window.dispatchEvent(new Event('focus'))
    expect(getVersion).toHaveBeenCalledOnce()
    worker.state = 'redundant'
    worker.dispatchEvent(new Event('statechange'))
    await flush()
    expect(app.snapshot()).toMatchObject({ status: 'failed', available: next, progress: { completed: 2, total: 5 }, showPrompt: false })
    await vi.advanceTimersByTimeAsync(15000)
    expect(app.snapshot().status).toBe('current')
  })

  it('checks immediately and on resume, focus, online, pageshow and five-minute foreground ticks', async () => {
    const app = createUpdates()
    stop = app.start()
    await flush()
    expect(service.register).toHaveBeenCalledWith('/sw.js', { updateViaCache: 'none' })
    expect(getVersion).toHaveBeenCalledWith(expect.stringMatching(/^\/version.json\?t=/), expect.objectContaining({ cache: 'no-store' }))
    expect(app.snapshot().status).toBe('current')
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await vi.advanceTimersByTimeAsync(300000)
    expect(getVersion).toHaveBeenCalledTimes(1)
    visibility.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    await flush()
    window.dispatchEvent(new Event('focus'))
    await flush()
    window.dispatchEvent(new Event('pageshow'))
    await flush()
    expect(getVersion).toHaveBeenCalledTimes(2)
    for (const event of ['online', 'focus', 'pageshow']) {
      await vi.advanceTimersByTimeAsync(2000)
      window.dispatchEvent(new Event(event))
      await flush()
    }
    await vi.advanceTimersByTimeAsync(300000)
    expect(getVersion).toHaveBeenCalledTimes(6)
    stop?.()
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(300000)
    expect(getVersion).toHaveBeenCalledTimes(6)
  })

  it('backs off after network errors and malformed deployments without reloading', async () => {
    const reload = vi.fn()
    const app = createUpdates(reload)
    getVersion.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ok: true, json: () => ({}) })
    stop = app.start()
    await flush()
    expect(app.snapshot().status).toBe('failed')
    await vi.advanceTimersByTimeAsync(15000)
    expect(app.snapshot().status).toBe('failed')
    await vi.advanceTimersByTimeAsync(30000)
    expect(app.snapshot().status).toBe('current')
    expect(reload).not.toHaveBeenCalled()
  })

  it('only offers an installed build, remembers deferral and never reloads drafts', async () => {
    const reload = vi.fn()
    const app = createUpdates(reload)
    const worker = Object.assign(new EventTarget(), {
      state: 'installing',
      postMessage: vi.fn((message, ports) => {
        if (message.type === 'GET_BUILD') ports[0].onmessage({ data: next })
      }),
    })
    const reg = Object.assign(new EventTarget(), { installing: worker })
    service.register.mockResolvedValue(reg)
    getVersion.mockResolvedValue(response(next))
    stop = app.start()
    await flush()
    expect(app.snapshot().showPrompt).toBe(false)
    worker.state = 'installed'
    worker.dispatchEvent(new Event('statechange'))
    await flush()
    expect(app.snapshot().showPrompt).toBe(true)
    app.later()
    await app.check()
    expect(app.snapshot().showPrompt).toBe(false)
    await app.check(true)
    expect(app.snapshot().showPrompt).toBe(true)
    for (const path of ['/entry', '/entry/templates', '/transactions/record/edit', '/stats/search', '/funds']) {
      history.replaceState(null, '', path)
      expect(canReload()).toBe(false)
      await app.apply()
    }
    expect(worker.postMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'SKIP_WAITING' }))
    history.replaceState(null, '', '/')
    const pending = app.apply()
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING', build: next.build })
    history.replaceState(null, '', '/entry')
    service.controller = worker
    worker.state = 'activated'
    service.dispatchEvent(new Event('controllerchange'))
    await pending
    expect(reload).not.toHaveBeenCalled()
    history.replaceState(null, '', '/')
    await app.apply()
    expect(reload).toHaveBeenCalledOnce()
  })
})
