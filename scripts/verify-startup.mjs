// Run after a production build with Playwright, Chrome and WebKit installed.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { preview } from 'vite'

const { chromium, webkit, devices } = createRequire(import.meta.url)('playwright')
const html = readFileSync('dist/index.html', 'utf8')
assert.ok(html.slice(0, 1024).includes('<meta charset="UTF-8"'))
assert.ok(html.includes('rel="preload" as="style" data-app-style'))
assert.ok(html.includes('data:image/svg+xml;base64,'))
const launches = [...html.matchAll(/href="(\/launch\/(\d+)x(\d+)@(\d)x\.png)"/g)]
assert.ok(launches.some(([, path]) => path === '/launch/390x844@3x.png'))
for (const [, path, w, h, ratio] of launches) {
  const png = readFileSync('dist' + path)
  assert.equal(png.readUInt32BE(16), w * ratio)
  assert.equal(png.readUInt32BE(20), h * ratio)
}
assert.ok(!readFileSync('dist/sw.js', 'utf8').includes('launch/'))

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const origin = 'http://127.0.0.1:' + server.httpServer.address().port
async function verify(engine) {
  const browser = await engine.launch(engine === chromium ? { channel: process.env.BROWSER_CHANNEL || 'chrome' } : {})
  try {
    const openPage = () => browser.newPage({
      ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, serviceWorkers: 'block',
    })
    const bundles = ['**/assets/*.css*', '**/assets/index-*.js']
    for (const pattern of bundles) {
      const page = await openPage()
      await page.route(pattern, async route => {
        await delay(2800)
        await route.continue()
      })
      await page.goto(origin)
      await page.getByRole('button', { name: '记账', exact: true }).waitFor()
      const [paint, loaded] = await page.evaluate(ext => [
        performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
        performance.getEntriesByType('resource').find(item => item.name.includes('/assets/index-') && item.name.endsWith(ext))?.responseEnd,
      ], pattern.includes('.css') ? '.css' : '.js')
      assert.ok(paint > 0 && paint < loaded && loaded >= 2800, JSON.stringify({ paint, loaded }))
      console.log(engine.name(), pattern, '首次内容绘制和资源到达时间（毫秒）', Math.round(paint), Math.round(loaded))
      await page.close()
    }

    // A missing bundle must never replace the launch screen with an empty or unstyled app.
    for (const pattern of bundles) {
      const page = await openPage()
      const home = page.getByRole('button', { name: '记账', exact: true })
      const retry = page.getByRole('button', { name: '重新加载' })
      await page.addInitScript(() => localStorage.setItem('accounting-book-color-scheme', 'dark'))
      let failures = 0
      await page.route(pattern, route => {
        failures++
        return route.fulfill({ status: 503, body: 'Unavailable' })
      })
      await page.goto(origin)
      assert.ok(failures > 0, pattern)
      await retry.waitFor({ timeout: 16000 })
      assert.equal(await home.count(), 0)
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(40, 30, 26)')
      assert.ok(await page.locator('.app-boot__mark').evaluate(el => getComputedStyle(el).backgroundImage.includes('data:image/svg+xml')))
      await page.unroute(pattern)
      await retry.click()
      await home.waitFor()
      assert.equal(await retry.count(), 0)
      await page.close()
    }
    console.log(engine.name(), '深色启动、样式或脚本加载失败后手动重试通过')
  } finally {
    await browser.close()
  }
}

try {
  const results = await Promise.allSettled([verify(webkit), verify(chromium)])
  for (const result of results) if (result.status === 'rejected') throw result.reason
} finally {
  server.httpServer.close()
}
