/** 听力播放器验收：播放器外观、变速、音色菜单、播放进度 */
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
await page.bringToFront()
const errors = []
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

const base = await page.evaluate(() => location.href.split('#')[0])
await page.goto(base + '#/practice/listening-b1-library', { waitUntil: 'networkidle2' })
await page.bringToFront()
// 等训练包通过 IPC 载入，固定 sleep 在冷启动时会取样过早
await page.waitForSelector('.player', { timeout: 15000 })
await sleep(500)

const dom = await page.evaluate(() => ({
  player: !!document.querySelector('.player'),
  pp: !!document.querySelector('.pp'),
  time: document.querySelector('.time')?.textContent?.trim(),
  rates: [...document.querySelectorAll('.sp')].map((b) => b.textContent.trim()),
  voice: document.querySelector('.v-trigger')?.textContent?.trim(),
  loop: !!document.querySelector('.loop'),
  hint: document.querySelector('.hint')?.textContent?.trim()
}))
console.log('播放器结构:', JSON.stringify(dom))
await page.screenshot({ path: `${OUT}/player-1-idle.png` })

// 打开音色菜单
await page.click('.v-trigger')
await sleep(400)
console.log('音色选项:', JSON.stringify(await page.evaluate(() =>
  [...document.querySelectorAll('.v-item .v-name')].map((e) => e.textContent.trim())
)))
await page.screenshot({ path: `${OUT}/player-2-voices.png` })
// 选男女分角色
const items = await page.$$('.v-item')
await items[3].click()
await sleep(300)
console.log('当前音色:', await page.evaluate(() => document.querySelector('.v-trigger')?.textContent?.trim()))

// 1.5 倍速
const sp = await page.$$('.sp')
await sp[3].click()
await sleep(300)
console.log('当前语速:', await page.evaluate(() => document.querySelector('.sp.on')?.textContent?.trim()))

// 开循环并播放，观察进度是否推进
await page.click('.loop')
await page.click('.pp')
await sleep(2500)
const during = await page.evaluate(() => ({
  time: document.querySelector('.time')?.textContent?.trim(),
  width: document.querySelector('.fill')?.style.width,
  speaking: document.querySelector('.pp')?.className
}))
console.log('播放 2.5 秒后:', JSON.stringify(during))
await page.screenshot({ path: `${OUT}/player-3-playing.png` })

await page.click('.pp')
await sleep(500)
console.log('停止后:', JSON.stringify(await page.evaluate(() => ({
  time: document.querySelector('.time')?.textContent?.trim(),
  width: document.querySelector('.fill')?.style.width
}))))
console.log('errors:', JSON.stringify(errors))
await browser.disconnect()
