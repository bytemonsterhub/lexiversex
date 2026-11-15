/** 只针对星穹大厅截图，便于快速迭代视觉 */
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
if (!page) throw new Error('没找到应用页面')

const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))

const base = await page.evaluate(() => location.href.split('#')[0])
await page.goto(base + '#/', { waitUntil: 'networkidle2' })
await sleep(2000)
await page.screenshot({ path: `${OUT}/hall-a.png` })

// 等自转一点再拍一张，看不同角度下的标签是否互相压字
await sleep(2600)
await page.screenshot({ path: `${OUT}/hall-b.png` })

const info = await page.evaluate(() => {
  const host = document.querySelector('.stage')
  const c = host?.querySelector('canvas')
  const hr = host?.getBoundingClientRect()
  const labels = [...document.querySelectorAll('.stage .label')].map((el) => {
    const r = el.getBoundingClientRect()
    return {
      t: el.querySelector('.name')?.textContent?.trim(),
      x: Math.round(r.x),
      y: Math.round(r.y),
      out: hr ? r.x < hr.x - 2 || r.right > hr.right + 2 || r.y < hr.y - 2 || r.bottom > hr.bottom + 2 : null
    }
  })
  return {
    canvas: c ? { w: c.clientWidth, h: c.clientHeight } : null,
    host: hr ? { w: Math.round(hr.width), h: Math.round(hr.height) } : null,
    labels,
    panelRows: [...document.querySelectorAll('.panel .station .line1 .name')].map((e) => e.textContent.trim()),
    vw: innerWidth,
    vh: innerHeight
  }
})
console.log(JSON.stringify(info, null, 1))
console.log('errors:', JSON.stringify(errors))
await browser.disconnect()
