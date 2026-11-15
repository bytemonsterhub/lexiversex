import { createRequire } from 'node:module'
const require = createRequire('D:/WorkJar/cet/lexiverse/tools/e2e.mjs')
const puppeteer = require('puppeteer-core')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9223', defaultViewport: null })
const pages = await browser.pages()
const page = pages.find((p) => p.url().startsWith('file://')) || pages[0]
await page.bringToFront()
const base = await page.evaluate(() => location.href.split('#')[0])
await page.goto(base + '#/practice/elite-paper-3', { waitUntil: 'networkidle2' })
await page.bringToFront()
await sleep(1800)
console.log('URL:', page.url())
console.log(JSON.stringify(await page.evaluate(() => ({
  h1: document.querySelector('h1')?.textContent?.trim(),
  meta: document.querySelector('.meta')?.textContent?.replace(/\s+/g, ' ').trim(),
  tabs: [...document.querySelectorAll('.right .g-tab')].map((t) => t.textContent.trim()),
  rightHTMLHead: document.querySelector('.right')?.innerHTML.slice(0, 600) || null,
  idAttrs: [...document.querySelectorAll('[id]')].map((e) => e.id).slice(0, 12),
  articleCount: document.querySelectorAll('article').length
}), null, 1)))
await browser.disconnect()
