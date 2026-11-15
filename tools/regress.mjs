/** 全路由回归：逐个页面截图并收集报错 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
const require = createRequire('D:/WorkJar/cet/lexiversex/package.json')
const puppeteer = require('puppeteer-core')
const OUT = 'shots'
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const PORT = process.argv[2] ?? '9223'
const browser = await puppeteer.connect({
  browserURL: `http://127.0.0.1:${PORT}`,
  defaultViewport: null,
  protocolTimeout: 300000
})
const pages = await browser.pages()
const page = pages.find((p) => p.url().startsWith('file://')) || pages[0]
await page.bringToFront()
const errors = []
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

const base = await page.evaluate(() => location.href.split('#')[0])
const cases = [
  ['#/', 'hall', ['.stage canvas', '.panel .station']],
  ['#/library', 'library', ['.card']],
  ['#/station/cet4', 'station-cet4', ['.card']],
  ['#/station/elite', 'station-elite', ['.card']],
  ['#/lexicon', 'lexicon', []],
  ['#/orbit', 'orbit', []],
  ['#/review', 'review', []],
  ['#/settings', 'settings', ['.settings', '.block']],
  ['#/practice/reading-b1-coffee', 'p-reading', ['.player', '.passage']],
  ['#/practice/grammar-b1-tenses', 'p-grammar', ['.bar .submit']],
  ['#/practice/elite-paper-2', 'p-elite2', ['.player', '.g-tab']],
  ['#/practice/listen-campus-1', 'p-listen', ['.player', '.blind-card', '.v-static']],
  ['#/practice/listen-culture-3', 'p-listen3', ['.player']],
  ['#/practice/postgrad-reading-1', 'p-postgrad', ['.passage', '.bar .submit']],
  ['#/station/postgrad', 'station-postgrad', ['.card']],
  ['#/import', 'import', ['.paste', '.steps']]
]

for (const [hash, name, expects] of cases) {
  await page.goto(base + hash, { waitUntil: 'networkidle2' })
  await page.bringToFront()
  await sleep(900)
  let ok = true
  for (const sel of expects) {
    try { await page.waitForSelector(sel, { timeout: 6000 }) } catch { ok = false }
  }
  // 打包版窗口不可见时 CDP 截图可能超时，留证据用，不参与判定
  try {
    await page.screenshot({ path: `${OUT}/rg-${name}.png`, captureBeyondViewport: false })
  } catch {
    /* 跳过 */
  }
  const title = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim() ?? '')
  console.log(`${ok ? 'OK ' : 'FAIL'} ${hash.padEnd(32)} ${title}`)
}
console.log('\nerrors:', JSON.stringify(errors, null, 1))
await browser.disconnect()
