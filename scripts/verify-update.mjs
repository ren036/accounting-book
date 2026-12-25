// Run with an old and a new production build. The browser gets an isolated origin and profile.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'

const { chromium, webkit, devices } = createRequire(import.meta.url)('playwright')
const [, , before, after = 'dist'] = process.argv
const checkResume = process.argv.includes('--resume')
const checkProgress = checkResume || process.argv.includes('--progress')
const useWebKit = process.argv.includes('--webkit')
const registrationGate = Promise.withResolvers()
const downloadGate = Promise.withResolvers()
const downloads = new Set()
const completedBeforeInterruption = new Set()
const mainScript = folder => readFileSync(join(folder, 'index.html'), 'utf8').match(/src="(\/assets\/index-[^"]+\.js)"/)[1]
// A metadata-only release has no new JS file to interrupt.
const entryUnchanged = mainScript(before) === mainScript(after)
const blocked = entryUnchanged ? '/index.html' : mainScript(after)
const supportsRetry = readFileSync(join(after, 'sw.js'), 'utf8').includes('/.install-pending')
const metadata = folder => JSON.parse(readFileSync(join(folder, 'version.json'), 'utf8'))
const first = metadata(before)
const next = metadata(after)
assert.notEqual(first.build, next.build)
let folder = before
let interrupted = false
let failures = 0
let checks = 0
let disconnected = false
const types = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
const server = createServer(async (req, res) => {
  if (disconnected) return res.writeHead(503).end()
  const path = new URL(req.url, 'http://localhost').pathname
  if (process.env.DEBUG_PWA) console.log(path)
  const file = extname(path) ? path : '/index.html'
  const type = types[extname(file)]
  if (path === '/version.json') checks++
  if (interrupted && file === blocked) {
    failures++
    return res.writeHead(503).end()
  }
  if (checkProgress && folder === before && file === '/sw.js') await registrationGate.promise
  if (folder === after) {
    downloads.add(file)
    if (interrupted && file.startsWith('/assets/')) completedBeforeInterruption.add(file)
    if (checkProgress && !interrupted && file === blocked) await downloadGate.promise
  }
  try {
    if (!type || !/^\/(?:assets\/)?[\w.-]+$/.test(file)) return res.writeHead(404).end()
    const content = readFileSync(join(folder, file))
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': content.length, Connection: 'close', 'Cache-Control': 'no-store' }).end(content)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const origin = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = useWebKit ? await webkit.launch() : await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true })
  const context = await browser.newContext(devices['iPhone 13'])
  async function setOffline(value) {
    // WebKit can still make service worker requests when the browser context is offline.
    disconnected = value
    if (!useWebKit) await context.setOffline(value)
  }
  const page = await context.newPage()
  page.on('pageerror', error => console.error(error))
  if (process.env.DEBUG_PWA) context.on('console', message => console.log(message.text()))
  if (process.env.DEBUG_PWA) page.on('requestfailed', req => console.log(req.url(), req.failure()))
  page.setDefaultTimeout(45000)
  const button = name => page.getByRole('button', { name, exact: true })
  const waitBuild = async build => page.waitForSelector('meta[name="app-build"][content="' + build + '"]', { state: 'attached' })
  const waitForCheck = async () => {
    // This is a distinct foreground visit, outside the focus/pageshow coalescing window.
    await page.waitForTimeout(1600)
    const count = checks
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    for (let i = 0; i < 100 && count === checks; i++) await page.waitForTimeout(50)
    assert.ok(checks > count)
  }
  await page.goto(origin)
  await waitBuild(first.build)
  if (checkProgress) {
    await button('设置').click()
    await page.getByText('当前已是最新版本。').waitFor({ timeout: 7000 })
    assert.equal(await page.evaluate(() => navigator.serviceWorker.controller), null)
    registrationGate.resolve()
    await button('首页').click()
    console.log('注册服务暂缓时，版本查询独立完成。')
  }
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated').catch(async error => {
    console.log(await page.evaluate(async () => ({ keys: await caches.keys(), active: (await navigator.serviceWorker.getRegistration())?.active?.state, text: document.body.innerText.slice(0, 150) })))
    throw error
  })
  await button('记账').click()
  await button('输入 7').click()
  await page.locator('textarea').first().fill('跨版本账单')
  folder = after
  interrupted = true
  await waitForCheck()
  // Registration state may briefly have no installing worker before updatefound is delivered.
  const expectedFailures = supportsRetry ? 3 : 1
  for (let i = 0; i < 150 && failures < expectedFailures; i++) await page.waitForTimeout(100)
  assert.ok(failures, 'The simulated asset failure must occur')
  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker.getRegistration()
    return !reg.installing && !reg.waiting && reg.active.state === 'activated'
  })
  if (checkResume) {
    assert.equal(failures, 3, '失败文件应单独重试两次')
    const partial = await page.evaluate(async build => {
      const cache = await caches.open('accounting-book-shell-' + build)
      return (await cache.keys()).map(req => new URL(req.url).pathname)
    }, next.build)
    assert.ok(partial.includes('/.install-pending'), JSON.stringify(partial))
    assert.ok(!partial.includes(blocked))
    assert.ok(partial.includes('/sunrise-180.png'))
    assert.ok(entryUnchanged || completedBeforeInterruption.size > 0)
    for (const path of completedBeforeInterruption) assert.ok(partial.includes(path))
  }
  assert.equal(await button('立即更新').count(), 0)
  assert.equal(await page.locator('textarea').first().inputValue(), '跨版本账单')
  await button('保存').click()
  await page.waitForURL(origin + '/')
  const savedRow = page.locator('.transaction-row').filter({ hasText: '跨版本账单' })
  await savedRow.waitFor()
  await setOffline(true)
  await page.reload()
  await waitBuild(first.build)
  await savedRow.waitFor()
  console.log('旧版可离线启动，下载失败未破坏草稿与账单。')
  const other = await context.newPage()
  await other.goto(origin)
  await other.locator('[data-page="entry"]').click()
  await other.locator('textarea').first().fill('另一窗口的草稿')
  await page.bringToFront()
  if (checkProgress) await button('设置').click()
  const firstPass = new Set(downloads)
  downloads.clear()
  interrupted = false
  await setOffline(false)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  if (checkProgress) {
    const status = page.getByText(/正在下载 v.*[1-9]\d?%/)
    await status.waitFor({ timeout: 16000 })
    console.log(await status.innerText())
    assert.equal(await button('立即更新').count(), 0)
    if (process.argv.includes('--evict')) {
      // Simulate loss of a previously copied resource in the new build's isolated cache.
      const removed = await page.evaluate(async build => {
        const cache = await caches.open('accounting-book-shell-' + build)
        return cache.delete('/sunrise-180.png')
      }, next.build)
      assert.ok(removed)
    }
    downloadGate.resolve()
  }
  await button('稍后更新').click()
  if (checkProgress) {
    const paths = await page.evaluate(async build => {
      const cache = await caches.open('accounting-book-shell-' + build)
      return (await cache.keys()).map(req => new URL(req.url).pathname).filter(path => path !== '/.offline-revisions.json')
    }, next.build)
    assert.ok(!paths.includes('/.install-pending'))
    assert.ok(paths.includes('/index.html') && paths.includes('/sunrise-180.png'))
    const reused = paths.filter(path => !downloads.has(path) && !firstPass.has(path))
    assert.ok(downloads.has('/index.html') || firstPass.has('/index.html'))
    assert.ok(reused.some(path => path.startsWith('/assets/')), '没有复用脚本或样式')
    assert.ok(reused.includes('/sunrise-180.png'))
    let bytes = 0
    for (const path of reused) {
      const original = readFileSync(join(before, path))
      assert.ok(original.equals(readFileSync(join(after, path))), '不能复用有变动的文件 ' + path)
      bytes += original.length
    }
    console.log('准备', paths.length, '个文件，复用', reused.length, '个，未压缩大小', bytes, '字节。')
    if (checkResume) {
      const fetched = paths.filter(path => downloads.has(path))
      assert.deepEqual(fetched.sort(), [...new Set(['/index.html', blocked])].sort())
      if (process.argv.includes('--metadata-only')) assert.equal(reused.length, paths.length - 1)
      console.log('中断后仅请求', fetched, '，完整保留了上次已下载的', completedBeforeInterruption.size, '个脚本和样式。')
    }
  }
  await waitForCheck()
  await page.waitForTimeout(500)
  assert.equal(await button('立即更新').count(), 0)
  await button('设置').click()
  await button('检查更新').click()
  await button('立即更新').click()
  if (process.env.DEBUG_PWA) {
    await page.waitForTimeout(2000)
    console.log(await page.evaluate(async () => ({
      build: document.querySelector('meta[name=app-build]').content,
      blockers: [...document.querySelectorAll('[role="dialog"], [data-update-blocked="true"], [data-loading="true"], textarea, [contenteditable="true"]')].map(el => el.outerHTML.slice(0, 150)),
      text: document.body.innerText.slice(0, 450),
      controller: navigator.serviceWorker.controller?.state, waiting: (await navigator.serviceWorker.getRegistration())?.waiting?.state,
    })))
  }
  await waitBuild(next.build)
  await page.getByText('构建编号　' + next.build).waitFor()
  assert.equal(await other.locator('textarea').first().inputValue(), '另一窗口的草稿')
  assert.equal(await other.locator('meta[name=app-build]').getAttribute('content'), first.build)
  await button('更新日志').click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await button('首页').click()
  await savedRow.waitFor()
  await setOffline(true)
  await page.reload()
  await waitBuild(next.build)
  await savedRow.waitFor()
  assert.equal(await page.locator('nav button').count(), 5)
  assert.equal(await page.evaluate(async () => !!(await caches.match('/version.json'))), false)
  console.log('升级通过', first, next, '稍后更新、手动激活、多窗口草稿、新版离线账单均通过。')
} finally {
  registrationGate.resolve()
  downloadGate.resolve()
  await browser?.close()
  server.close()
}
