/** 校验切换分组后盲听模式是否正确重建 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
const require = createRequire('D:/WorkJar/cet/lexiverse/tools/e2e.mjs')
const puppeteer = require('puppeteer-core')
const OUT = 'shots'
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9223', defaultViewport: null })
const pages = await browser.pages()
const page = pages.find((p) => p.url().startsWith('file://')) || pages[0]
// 窗口被遮挡时 Chromium 会节流 rAF 与 CSS 过渡，路由会卡在 fade-leave-active 不回位
await page.bringToFront()
const errors = []
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

const base = await page.evaluate(() => location.href.split('#')[0])
const go = async (h) => {
  await page.goto(base + h, { waitUntil: 'networkidle2' })
  await page.bringToFront()
  await sleep(1100)
}

await go('#/station/elite')
console.log('URL:', page.url(), '| 卡片:', await page.evaluate(() => document.querySelectorAll('.card').length))
const card = await page.$('.card')
await card.click()
await sleep(1600)
await page.screenshot({ path: `${OUT}/e1-g1-writing.png` })

const tabs = await page.$$('.right .g-tab')
console.log('右侧分组标签数:', tabs.length)
if (!tabs.length) {
  console.log('DOM 摘要:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.app > *, .shell > *')].map((e) => e.className))))
  console.log('errors:', JSON.stringify(errors))
  await browser.disconnect()
  process.exit(0)
}

await tabs[1].click()
await sleep(1100)
await page.screenshot({ path: `${OUT}/e1-g2-listening.png` })
const st = await page.evaluate(() => ({
  blindCard: !!document.querySelector('.blind-card'),
  play: !!document.querySelector('.play'),
  reveal: !!document.querySelector('.reveal')
}))
console.log('Part II 盲听状态:', JSON.stringify(st))

if (st.reveal) {
  await (await page.$('.reveal')).click()
  await sleep(700)
  await page.screenshot({ path: `${OUT}/e1-g2-revealed.png` })
  console.log('展开原文后出现「显示原文」开关:', await page.evaluate(() => !!document.querySelector('.toggle')))
}

await tabs[0].click()
await sleep(800)
console.log('切回 Part I:', JSON.stringify(await page.evaluate(() => ({
  title: document.querySelector('.passage .p-head h2')?.textContent?.trim(),
  blindCard: !!document.querySelector('.blind-card')
}))))
await page.screenshot({ path: `${OUT}/e1-g1-writing.png` })
console.log('errors:', JSON.stringify(errors))
await browser.disconnect()
