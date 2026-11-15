/** 真实音频链路验收：自定义协议、时长、播放推进、拖动 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
const require = createRequire('D:/WorkJar/cet/lexiverse/tools/e2e.mjs')
const puppeteer = require('puppeteer-core')

const OUT = 'shots'
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${process.env.PORT || 9223}`, defaultViewport: null })
const pages = await browser.pages()
const page = pages.find((p) => p.url().startsWith('file://')) || pages[0]
await page.bringToFront()
const errors = []
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})

const base = await page.evaluate(() => location.href.split('#')[0])
await page.goto(base + '#/practice/listen-campus-1', { waitUntil: 'networkidle2' })
await page.bringToFront()
await page.waitForSelector('.player', { timeout: 15000 })
await sleep(1200)

const idle = await page.evaluate(() => ({
  time: document.querySelector('.time')?.textContent?.trim(),
  voiceStatic: document.querySelector('.v-static')?.textContent?.trim() || null,
  voiceMenu: !!document.querySelector('.v-trigger'),
  blind: !!document.querySelector('.blind-card'),
  title: document.querySelector('.p-head h2')?.textContent?.trim(),
  speakers: [...document.querySelectorAll('.who')].map((e) => e.textContent.trim()).slice(0, 4),
  audioSrc: document.querySelector('audio')?.src || null
}))
console.log('初始:', JSON.stringify(idle))
await page.screenshot({ path: `${OUT}/audio-1-idle.png` })

// 播放 3 秒看进度
await page.click('.pp')
await sleep(3200)
const during = await page.evaluate(() => ({
  time: document.querySelector('.time')?.textContent?.trim(),
  width: document.querySelector('.fill')?.style.width,
  on: document.querySelector('.pp')?.className,
  notice: document.querySelector('.notice')?.textContent?.trim() || null
}))
console.log('播放 3.2 秒:', JSON.stringify(during))
await page.screenshot({ path: `${OUT}/audio-2-playing.png` })

// 拖到 60%
const box = await page.evaluate(() => {
  const r = document.querySelector('.track').getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
})
await page.mouse.click(box.x + box.w * 0.6, box.y + box.h / 2)
await sleep(700)
const seeked = await page.evaluate(() => ({
  time: document.querySelector('.time')?.textContent?.trim(),
  width: document.querySelector('.fill')?.style.width
}))
console.log('拖到 60% 后:', JSON.stringify(seeked))
await page.screenshot({ path: `${OUT}/audio-3-seek.png` })

// 1.5 倍速 + 循环
const sp = await page.$$('.sp')
await sp[3].click()
await page.click('.loop')
await sleep(400)
console.log('速率/循环:', JSON.stringify(await page.evaluate(() => ({
  rate: document.querySelector('.sp.on')?.textContent?.trim(),
  loop: document.querySelector('.loop')?.className
}))))

console.log('errors:', JSON.stringify(errors))
await browser.disconnect()
