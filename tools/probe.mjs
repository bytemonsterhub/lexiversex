import { createRequire } from 'node:module'
const require = createRequire('D:/WorkJar/cet/lexiverse/tools/e2e.mjs')
const puppeteer = require('puppeteer-core')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9223', defaultViewport: null })
const pages = await browser.pages()
const page = pages.find((p) => p.url().startsWith('file://')) || pages[0]
console.log('当前 URL:', page.url())
console.log('DOM:', JSON.stringify(await page.evaluate(() => ({
  title: document.title,
  rootChildren: [...document.querySelector('.app, #app')?.children ?? []].map((e) => e.className || e.tagName),
  h1: [...document.querySelectorAll('h1')].map((h) => h.textContent.trim()).slice(0, 4),
  cards: document.querySelectorAll('.card').length,
  classes: [...new Set([...document.querySelectorAll('*')].map((e) => e.className).filter((c) => typeof c === 'string'))].slice(0, 40)
}))))
await browser.disconnect()
