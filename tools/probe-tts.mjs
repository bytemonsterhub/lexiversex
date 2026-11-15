import { createRequire } from 'node:module'
const require = createRequire('D:/WorkJar/cet/lexiverse/tools/e2e.mjs')
const puppeteer = require('puppeteer-core')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9223', defaultViewport: null })
const pages = await browser.pages()
const page = pages.find((p) => p.url().startsWith('file://')) || pages[0]
await page.bringToFront()

const res = await page.evaluate(async () => {
  const synth = window.speechSynthesis
  const voices = synth.getVoices()
  const log = []
  const u = new SpeechSynthesisUtterance('Hello, this is a short test of the speech engine.')
  u.lang = 'en-US'
  u.rate = 1
  u.onstart = () => log.push('start')
  u.onend = () => log.push('end')
  u.onerror = (e) => log.push('error:' + (e.error || 'unknown'))
  u.onboundary = (e) => log.push('boundary:' + e.charIndex)
  synth.speak(u)
  await new Promise((r) => setTimeout(r, 3000))
  return {
    voiceCount: voices.length,
    voiceNames: voices.slice(0, 12).map((v) => v.name + '/' + v.lang),
    log,
    speakingAfter: synth.speaking,
    pending: synth.pending
  }
})
console.log(JSON.stringify(res, null, 1))
await browser.disconnect()
