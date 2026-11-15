/** 精练苍穹验收：星港列表 → 进入卷一 → 各分组切换 → 交卷 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
const require = createRequire('D:/WorkJar/cet/lexiverse/tools/e2e.mjs')
const puppeteer = require('puppeteer-core')

const PORT = process.env.PORT || '9223'
const OUT = 'shots'
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null })
const pages = await browser.pages()
const page = pages.find((p) => p.url().startsWith('file://')) || pages[0]
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))

const base = await page.evaluate(() => location.href.split('#')[0])
const go = async (h) => { await page.goto(base + h, { waitUntil: 'networkidle2' }); await sleep(800) }

// 1. 大厅
await go('#/')
await sleep(1500)
await page.screenshot({ path: `${OUT}/hall-c.png` })
const bar = await page.evaluate(() => [...document.querySelectorAll('.status .stat')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()))
const eliteRow = await page.evaluate(() => {
  const li = [...document.querySelectorAll('.panel .station')].find((e) => e.textContent.includes('精练苍穹'))
  return li ? li.textContent.replace(/\s+/g, ' ').trim() : '未找到'
})
console.log('状态条:', bar.join(' | '))
console.log('面板·精练苍穹:', eliteRow)

// 2. 星港列表
await go('#/station/elite')
await page.screenshot({ path: `${OUT}/elite-library.png` })
const cards = await page.evaluate(() => [...document.querySelectorAll('.card')].map((e) => ({
  title: (e.querySelector('.title, h3, h2')?.textContent || e.textContent).replace(/\s+/g, ' ').trim().slice(0, 46)
})))
console.log('列表卡片:', JSON.stringify(cards, null, 1))

// 3. 进入卷一
const first = await page.$('.card')
await first.click()
await sleep(1400)
await page.screenshot({ path: `${OUT}/elite-p1-part1.png` })

const packInfo = await page.evaluate(() => {
  const groups = document.querySelectorAll('.g-tab')
  return {
    tabs: [...groups].map((g) => g.textContent.replace(/\s+/g, ' ').trim()),
    passageTitle: document.querySelector('.passage .p-head h2')?.textContent?.trim() || null,
    qCount: document.querySelectorAll('.qcard, .question').length,
    kinds: [...document.querySelectorAll('.qcard .kind, .kind')].map((k) => k.textContent.trim())
  }
})
console.log('练习页:', JSON.stringify(packInfo, null, 1))

// 4. 逐组切换截图
const tabs = await page.$$('.g-tab')
for (const [i, t] of tabs.entries()) {
  await t.click()
  await sleep(700)
  await page.screenshot({ path: `${OUT}/elite-p1-g${i + 1}.png` })
  const head = await page.evaluate(() => ({
    title: document.querySelector('.passage .p-head h2')?.textContent?.trim() || null,
    firstStem: document.querySelector('.qcard .stem, .stem')?.textContent?.trim().slice(0, 60) || null
  }))
  console.log(`  组 ${i + 1}:`, JSON.stringify(head))
}

console.log('\nerrors:', JSON.stringify(errors))
await browser.disconnect()
