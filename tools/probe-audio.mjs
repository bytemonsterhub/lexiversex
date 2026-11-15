import { createRequire } from 'node:module'
const require = createRequire('D:/WorkJar/cet/lexiverse/tools/e2e.mjs')
const puppeteer = require('puppeteer-core')
const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9223', defaultViewport: null })
const pages = await browser.pages()
const page = pages.find((p) => p.url().startsWith('file://')) || pages[0]
console.log(JSON.stringify(await page.evaluate(async () => {
  const out = {}
  try {
    const devs = await navigator.mediaDevices.enumerateDevices()
    out.outputs = devs.filter((d) => d.kind === 'audiooutput').map((d) => d.label || '(无标签)')
    out.inputs = devs.filter((d) => d.kind === 'audioinput').length
  } catch (e) { out.enumErr = String(e) }
  try {
    const ctx = new AudioContext()
    out.sampleRate = ctx.sampleRate
    out.state = ctx.state
    out.maxChannelCount = ctx.destination.maxChannelCount
    await ctx.close()
  } catch (e) { out.ctxErr = String(e) }
  return out
}), null, 1))
await browser.disconnect()
