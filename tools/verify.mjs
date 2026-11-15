/**
 * 视觉与交互验证：连上正在运行的 Electron（--remote-debugging-port），
 * 逐个路由截图并收集渲染进程报错。
 *
 * 复用相邻项目的 puppeteer-core，避免为一次性脚本再装一套浏览器依赖。
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'

const require = createRequire('D:/WorkJar/cet/lexiverse/tools/e2e.mjs')
const puppeteer = require('puppeteer-core')

const PORT = process.env.PORT || '9223'
const OUT = 'shots'
fs.mkdirSync(OUT, { recursive: true })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await puppeteer.connect({
  browserURL: `http://127.0.0.1:${PORT}`,
  defaultViewport: null
})
const pages = await browser.pages()
const page = pages.find((p) => p.url().startsWith('file://')) || pages[0]
if (!page) throw new Error('没找到应用页面')

const errors = []
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))
page.on('close', () => console.log('!! page closed'))
page.on('error', (e) => console.log('!! page crashed:', e.message))

const shot = async (name) => {
  await sleep(650)
  await page.screenshot({ path: `${OUT}/${name}.png` })
  console.log('shot', name)
}

const base = await page.evaluate(() => location.href.split('#')[0])

const go = async (hash) => {
  await page.goto(base + hash, { waitUntil: 'networkidle2' })
  await sleep(700)
}

// 1. 总览
await go('#/')
await shot('01-home')

// 2. 训练库
await go('#/library')
await shot('02-library')

// 3. 进入第一个训练包
const firstCard = await page.$('.card')
if (!firstCard) throw new Error('训练库没有卡片')
await firstCard.click()
await sleep(900)
await shot('03-practice')

// 4. 作答：逐题点选，逐次打印，便于定位哪一步让页面消失
const opts = await page.$$('.opt')
console.log('options found:', opts.length)
for (const [i, o] of opts.entries()) {
  if (i >= 8) break
  await o.click()
  console.log('  clicked opt', i)
  await sleep(160)
}
await shot('04-answered')

// 5. 交卷（可能有未答确认弹窗）
const submitBtn = await page.$('.bar .submit')
await submitBtn.click()
await sleep(500)
const dialog = await page.$('.dialog .submit')
if (dialog) {
  await dialog.click()
  await sleep(900)
}
await shot('05-result')

// 6. 复盘
await go('#/review')
await shot('06-review')

// 7. 设置
await go('#/settings')
await shot('07-settings')

// 8. 浅色主题
const lightBtn = await page.$$('.seg button')
if (lightBtn[1]) {
  await lightBtn[1].click()
  await sleep(400)
  await shot('08-light')
  await lightBtn[0].click()
  await sleep(300)
}

// 9. 听力包：应进入盲听模式，能看到播放器与展开原文
await go('#/practice/listening-b1-library')
await shot('09-listening')

const blindCard = await page.$('.blind-card')
console.log('盲听卡片:', blindCard ? '存在' : '缺失')
const playBtn = await page.$('.play')
console.log('播放按钮:', playBtn ? '存在' : '缺失')

if (blindCard) {
  const reveal = await page.$('.reveal')
  if (reveal) {
    await reveal.click()
    await sleep(400)
    await shot('10-listening-text')
  }
}

console.log('\nURL:', page.url())
console.log('errors:', JSON.stringify(errors, null, 2))
await browser.disconnect()
