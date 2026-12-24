// Run with an old and a new production build. The browser gets an isolated origin and profile.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const [, , before, after = 'dist'] = process.argv
const metadata = folder => JSON.parse(readFileSync(join(folder, 'version.json'), 'utf8'))
const first = metadata(before)
const next = metadata(after)
assert.notEqual(first.build, next.build)
let folder = before
let interrupted = false
let failures = 0
let checks = 0
const types = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  if (process.env.DEBUG_PWA) console.log(path)
  const file = extname(path) ? path : '/index.html'
  const type = types[extname(file)]
  if (path === '/version.json') checks++
  if (interrupted && file.startsWith('/assets/index-') && file.endsWith('.js')) {
    failures++
    return res.writeHead(503).end()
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
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true })
  const context = await browser.newContext(devices['iPhone 13'])
  const page = await context.newPage()
  page.on('pageerror', error => console.error(error))
  if (process.env.DEBUG_PWA) context.on('console', message => console.log(message.text()))
  if (process.env.DEBUG_PWA) page.on('requestfailed', req => console.log(req.url(), req.failure()))
  page.setDefaultTimeout(45000)
  const button = name => page.getByRole('button', { name, exact: true })
  const waitBuild = async build => page.waitForSelector('meta[name="app-build"][content="' + build + '"]', { state: 'attached' })
  const waitForCheck = async () => {
    const count = checks
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    for (let i = 0; i < 100 && count === checks; i++) await page.waitForTimeout(50)
    assert.ok(checks > count)
  }
  await page.goto(origin)
  await waitBuild(first.build)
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
  for (let i = 0; i < 100 && !failures; i++) await page.waitForTimeout(100)
  assert.ok(failures, 'The simulated asset failure must occur')
  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker.getRegistration()
    return !reg.installing && !reg.waiting && reg.active.state === 'activated'
  })
  assert.equal(await button('立即更新').count(), 0)
  assert.equal(await page.locator('textarea').first().inputValue(), '跨版本账单')
  await button('保存').click()
  await page.waitForURL(origin + '/')
  const savedRow = page.locator('.transaction-row').filter({ hasText: '跨版本账单' })
  await savedRow.waitFor()
  await context.setOffline(true)
  await page.reload()
  await waitBuild(first.build)
  await savedRow.waitFor()
  console.log('旧版可离线启动，下载失败未破坏草稿与账单。')
  const other = await context.newPage()
  await other.goto(origin)
  await other.locator('[data-page="entry"]').click()
  await other.locator('textarea').first().fill('另一窗口的草稿')
  interrupted = false
  await context.setOffline(false)
  await page.bringToFront()
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await button('稍后更新').click()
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
  await context.setOffline(true)
  await page.reload()
  await waitBuild(next.build)
  await savedRow.waitFor()
  assert.equal(await page.locator('nav button').count(), 5)
  assert.equal(await page.evaluate(async () => !!(await caches.match('/version.json'))), false)
  console.log('升级通过', first, next, '稍后更新、手动激活、多窗口草稿、新版离线账单均通过。')
} finally {
  await browser?.close()
  server.close()
}
