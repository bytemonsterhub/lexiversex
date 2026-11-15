import { createRequire } from 'node:module'
const require = createRequire('D:/WorkJar/cet/lexiverse/tools/e2e.mjs')
const puppeteer = require('puppeteer-core')
const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9223', defaultViewport: null })
const pages = await browser.pages()
const page = pages.find((p) => p.url().startsWith('file://')) || pages[0]
await page.bringToFront()

const res = await page.evaluate(async () => {
  const synth = window.speechSynthesis
  const zh = synth.getVoices().find((v) => /Huihui|Yaoyao|Kangkang/i.test(v.name))
  const run = (label, setup) => new Promise((resolve) => {
    const log = []
    const u = new SpeechSynthesisUtterance('Good morning. How many places are left on the morning tour?')
    u.rate = 1
    setup(u)
    u.onstart = () => log.push('start')
    u.onend = () => { log.push('end'); resolve({ label, log }) }
    u.onerror = (e) => { log.push('error:' + (e.error || '?')); resolve({ label, log }) }
    u.onboundary = (e) => log.push('b' + e.charIndex)
    synth.speak(u)
    setTimeout(() => resolve({ label, log: [...log, 'timeout'] }), 12000)
  })
  const a = await run('中文音色-不设lang', (u) => { if (zh) u.voice = zh })
  const b = await run('中文音色-lang=zh-CN', (u) => { if (zh) u.voice = zh; u.lang = 'zh-CN' })
  const c = await run('中文音色-lang=en-US', (u) => { if (zh) u.voice = zh; u.lang = 'en-US' })
  return { zh: zh ? zh.name : null, results: [a, b, c] }
})
console.log(JSON.stringify(res, null, 1))
await browser.disconnect()
