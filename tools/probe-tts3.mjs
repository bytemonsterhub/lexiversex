import { createRequire } from 'node:module'
const require = createRequire('D:/WorkJar/cet/lexiverse/tools/e2e.mjs')
const puppeteer = require('puppeteer-core')
const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9223', defaultViewport: null })
const pages = await browser.pages()
const page = pages.find((p) => p.url().startsWith('file://')) || pages[0]
await page.bringToFront()
console.log(JSON.stringify(await page.evaluate(async () => {
  const synth = window.speechSynthesis
  const run = (text) => new Promise((resolve) => {
    const log = []
    const u = new SpeechSynthesisUtterance(text)
    u.onstart = () => log.push('start')
    u.onend = () => { log.push('end'); resolve(log) }
    u.onerror = (e) => { log.push('error:' + (e.error || '?')); resolve(log) }
    synth.speak(u)
    setTimeout(() => resolve([...log, 'timeout']), 8000)
  })
  return { zh: await run('你好，这是一段中文测试。'), en: await run('Hello world.') }
}), null, 1))
await browser.disconnect()
