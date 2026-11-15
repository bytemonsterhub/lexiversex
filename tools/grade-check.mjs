/** 按正确答案自动作答，验证判分链路（客观题自动判、主观题标 manual） */
import { createRequire } from 'node:module'
import fs from 'node:fs'
const require = createRequire('D:/WorkJar/cet/lexiverse/tools/e2e.mjs')
const puppeteer = require('puppeteer-core')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const packFile = process.argv[2] || 'elite-paper-1'
const pack = JSON.parse(fs.readFileSync(`builtin/content/${packFile}.json`, 'utf8'))
const ans = new Map(pack.questions.map((q) => [q.id, q.answer]))

const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9223', defaultViewport: null })
const pages = await browser.pages()
const page = pages.find((p) => p.url().startsWith('file://')) || pages[0]
await page.bringToFront()
const errors = []
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

const base = await page.evaluate(() => location.href.split('#')[0])
await page.goto(base + `#/practice/${pack.id}`, { waitUntil: 'networkidle2' })
await page.bringToFront()
await sleep(1500)

const tabs = await page.$$('.right .g-tab')
for (let g = 0; g < tabs.length; g += 1) {
  await tabs[g].click()
  await sleep(450)
  const res = await page.evaluate((answers) => {
    const done = []
    // 单选：点正确 key 对应的选项
    for (const card of document.querySelectorAll('.qcard, [id^="q-"]')) {
      const qid = card.id.replace(/^q-/, '')
      if (!qid || !(qid in answers)) continue
      const want = answers[qid]
      const opts = card.querySelectorAll('.opt')
      if (opts.length) {
        const target = [...opts].find((o) => (o.querySelector('.key')?.textContent || '').trim() === want)
        if (target) { target.click(); done.push(qid + '=' + want) }
      } else {
        // blank 用 input，short 用 textarea，两者都要走原生 setter + input 事件
        const el = card.querySelector('textarea') || card.querySelector('.blank input')
        if (el) {
          const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, Array.isArray(want) ? want.join(' ') : String(want))
          el.dispatchEvent(new Event('input', { bubbles: true }))
          done.push(qid + '=' + String(want).slice(0, 12))
        }
      }
    }
    return done
  }, Object.fromEntries(ans))
  console.log(`组 ${g + 1} 作答:`, res.join(', ') || '（无）')
}

await sleep(400)
console.log('已答计数:', await page.evaluate(() => document.querySelector('.progress-block .progress-text')?.textContent?.replace(/\s+/g, ' ').trim()))

// 交卷
await page.click('.bar .submit')
await sleep(700)
const dialog = await page.$('.dialog .submit')
if (dialog) { await dialog.click(); await sleep(1200) }
await page.screenshot({ path: `shots/grade-${pack.id}.png` })
console.log('URL:', page.url())
const summary = await page.evaluate(() => ({
  h1: document.querySelector('h1')?.textContent?.trim(),
  scores: [...document.querySelectorAll('.score, .big, .num, .stat b')].map((e) => e.textContent.trim()).slice(0, 8),
  manualHints: [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && /主观|人工|参考/.test(e.textContent)).map((e) => e.textContent.trim()).slice(0, 6)
}))
console.log('结果页:', JSON.stringify(summary, null, 1))
console.log('errors:', JSON.stringify(errors))
await browser.disconnect()
