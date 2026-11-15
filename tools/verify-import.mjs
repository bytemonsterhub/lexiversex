/**
 * 真题导入全链路验证。
 *
 * 走真实 UI：粘贴 → 解析 → 校对 → 保存 → 练习页作答 → 判分。
 * 不 mock 任何环节 —— 只要这条链路通了，用户拿它导自家真题就是通的。
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'

const require = createRequire('D:/WorkJar/cet/lexiversex/package.json')
const puppeteer = require('puppeteer-core')

const OUT = 'shots'
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let fail = 0
const ok = (cond, label, extra) => {
  if (cond) console.log(`  ✓ ${label}`)
  else {
    fail += 1
    console.log(`  ✗ ${label}${extra === undefined ? '' : `  → ${JSON.stringify(extra)}`}`)
  }
}

const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9223', defaultViewport: null })
const pages = await browser.pages()
const page = pages.find((p) => p.url().startsWith('file://')) || pages[0]
await page.bringToFront()

const errors = []
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})

async function clickText(text) {
  const hit = await page.evaluate((t) => {
    const els = [...document.querySelectorAll('button')]
    const el = els.find((e) => (e.textContent || '').trim().includes(t))
    if (!el) return false
    el.click()
    return true
  }, text)
  if (!hit) throw new Error(`找不到按钮：${text}`)
  await sleep(320)
}

const base = await page.evaluate(() => location.href.split('#')[0])

/**
 * 整页重载到目标路由。
 *
 * 不能用 router.push 之后的 DOM：窗口在自动化环境里不可见，CSS transition 的 rAF
 * 不跑，Vue 的 <Transition> 会永远停在 fade-leave-active，DOM 卡在旧页面（hash 已经变了）。
 * 这是无头验证的环境限制，不是产品问题 —— 所以每次换页都重新加载整个文档。
 */
async function hardNav(hash) {
  await page.goto(`${base}${hash}`, { waitUntil: 'networkidle2' })
  await page.reload({ waitUntil: 'networkidle2' })
  await page.bringToFront()
  await sleep(800)
}

// ---- 1. 打开导入页 ----
console.log('\n[1] 从训练库点入口进入')
await hardNav('#/library')
await page.waitForSelector('.import-btn', { timeout: 15000 })
ok(true, '训练库出现「导入真题」按钮')

// 真点一下，确认入口真的改了路由（DOM 会因过渡卡住，所以只看 hash）
await page.evaluate(() => document.querySelector('.head-actions .import-btn')?.click())
await sleep(500)
ok((await page.evaluate(() => location.hash)) === '#/import', '点按钮后路由切到 #/import')

await hardNav('#/import')
await page.waitForSelector('.paste', { timeout: 15000 })
ok(true, '导入页渲染出粘贴框')
ok(
  await page.evaluate(() => document.querySelectorAll('.steps li').length === 2),
  '两步流程指示器存在'
)

// ---- 2. 填入示例并解析 ----
console.log('\n[2] 填入示例并解析')
await clickText('填入示例')
const pasted = await page.evaluate(() => document.querySelector('.paste')?.value?.length ?? 0)
ok(pasted > 500, `示例文本已填入（${pasted} 字）`, pasted)

await clickText('开始解析')
await sleep(700)
await page.waitForSelector('.statbar', { timeout: 8000 })

const stats = await page.evaluate(() => {
  const bar = document.querySelector('.statbar')
  const mats = document.querySelectorAll('.mat').length
  const qs = document.querySelectorAll('.q').length
  const missing = document.querySelectorAll('.q.missing').length
  return { text: bar?.textContent?.replace(/\s+/g, ' ').trim(), mats, qs, missing }
})
console.log(`  统计条: ${stats.text}`)
ok(stats.qs === 4, '校对区列出 4 道题', stats.qs)
ok(stats.mats === 2, '切成 2 段材料', stats.mats)
ok(stats.missing === 0, '4 道题答案全部解析出来', stats.missing)

const titles = await page.evaluate(() =>
  [...document.querySelectorAll('.mat-title')].map((e) => e.textContent.trim())
)
ok(titles.includes('News Report One'), '材料标题 News Report One', titles)
ok(titles.includes('Passage One'), '材料标题 Passage One', titles)
await page.screenshot({ path: `${OUT}/imp-review.png` })

// ---- 3. 改一道答案，确认可编辑 ----
console.log('\n[3] 校对区可编辑')
const before = await page.evaluate(() => {
  const q = document.querySelectorAll('.q')[0]
  return [...q.querySelectorAll('.keys button')].find((b) => b.classList.contains('on'))?.textContent?.trim()
})
const clicked = await page.evaluate(() => {
  const q = document.querySelectorAll('.q')[0]
  const target = [...q.querySelectorAll('.keys button')].find((b) => !b.classList.contains('on'))
  const label = target?.textContent?.trim()
  target?.click()
  return label
})
await sleep(300)
const after = await page.evaluate(() => {
  const q = document.querySelectorAll('.q')[0]
  return [...q.querySelectorAll('.keys button')].find((b) => b.classList.contains('on'))?.textContent?.trim()
})
ok(after === clicked && after !== before, `点字母能改答案（${before} → ${after}）`, { before, clicked, after })
// 改回来
await page.evaluate((want) => {
  const q = document.querySelectorAll('.q')[0]
  ;[...q.querySelectorAll('.keys button')]
    .find((b) => b.textContent.trim() === want)
    ?.click()
}, before)
await sleep(250)

// ---- 4. 保存 ----
console.log('\n[4] 保存并开始练习')
await clickText('保存并开始练习')
await sleep(1600)
const hash = await page.evaluate(() => location.hash)
const packId = (hash.match(/#\/practice\/([\w-]+)/) || [])[1] ?? ''
ok(Boolean(packId), `保存后路由切到练习页（${packId || '未跳转'}）`, hash)
if (!packId) {
  await page.screenshot({ path: `${OUT}/imp-save-fail.png` })
  console.log('  页面提示：', await page.evaluate(() => document.querySelector('.err')?.textContent ?? '(无)'))
  console.log('\nerrors:', JSON.stringify(errors, null, 1))
  await browser.disconnect()
  process.exit(1)
}

// ---- 5. 练习页渲染 ----
console.log('\n[5] 练习页')
await hardNav(`#/practice/${packId}`)
await page.waitForSelector('.work', { timeout: 15000 })
await sleep(500)
const pack = await page.evaluate((id) => window.api.library.get(id), packId)
ok(pack?.questions?.length === 4, '内容包里有 4 道题', pack?.questions?.length)
ok(pack?.passages?.length === 2, '内容包里有 2 段材料', pack?.passages?.length)
ok(
  pack?.questions?.every((q) => q.options?.some((o) => o.key === q.answer)),
  '每道题的答案都在选项里（能自动判分）'
)
ok(pack?.meta?.author === '用户导入', '标记为用户导入（可删除）', pack?.meta?.author)
await page.screenshot({ path: `${OUT}/imp-practice.png` })

// ---- 6. 作答 ----
console.log('\n[6] 按正确答案作答')
// 左侧有宽版分组条，右侧是 compact 版，两套都带 .g-tab —— 只取一套，否则索引翻倍错位
let tabSel = '.group-tabs:not(.compact) .g-tab'
let tabCount = await page.evaluate((s) => document.querySelectorAll(s).length, tabSel)
if (tabCount === 0) {
  tabSel = '.g-tab'
  tabCount = await page.evaluate((s) => document.querySelectorAll(s).length, tabSel)
}
console.log(`  分组数：${tabCount}`)
const rounds = Math.max(1, tabCount)
for (let i = 0; i < rounds; i += 1) {
  if (tabCount > 1) {
    await page.evaluate(
      (idx, s) => {
        document.querySelectorAll(s)[idx]?.click()
      },
      i,
      tabSel
    )
    await sleep(500)
  }
  const picked = await page.evaluate((p) => {
    const qs = [...document.querySelectorAll('.right .q')]
    let n = 0
    for (const el of qs) {
      const stem = el.querySelector('.stem')?.textContent?.trim() ?? ''
      const q = p.questions.find((x) => x.stem === stem)
      if (!q) continue
      const idx = q.options.findIndex((o) => o.key === q.answer)
      if (idx < 0) continue
      el.querySelectorAll('.opt')[idx]?.click()
      n += 1
    }
    return n
  }, pack)
  console.log(`  第 ${i + 1} 组点了 ${picked} 题`)
}
await sleep(400)

// ---- 7. 交卷并核对判分 ----
console.log('\n[7] 交卷判分')
await page.evaluate(() => document.querySelector('.bar .submit')?.click())
await sleep(600)
// 可能出现「还有题没做」确认框
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.dialog button')]
  const go = btns.find((b) => (b.textContent || '').includes('仍然交卷'))
  go?.click()
})
await sleep(1800)

// 结果页的数据在内存 store 里，整页重载会丢；判分结果直接查落盘记录更硬
const attempt = await page.evaluate(async (id) => {
  const list = await window.api.practice.attempts(id)
  // 那次练习在开始时就会建一条未完成记录，交卷后才写 finishedAt
  return list.find((a) => a.finishedAt) ?? list[0] ?? null
}, packId)
console.log(`  最近一次作答：${attempt?.correct}/${attempt?.total}，correct=${attempt?.correct}`)
ok(Boolean(attempt?.finishedAt), '这次作答已落盘', attempt?.finishedAt)
ok(attempt?.correct === 4 && attempt?.total === 4, '4 题全部判对（判分链路正常）', {
  correct: attempt?.correct,
  total: attempt?.total
})
ok((await page.evaluate(() => location.hash)).includes('#/result/'), '交卷后进入结果页')

// ---- 8. 清理：删掉这次导入的包 ----
console.log('\n[8] 删除导入的包')
const removed = await page.evaluate((id) => window.api.library.remove(id), packId)
ok(removed?.ok === true, '删除成功', removed)
const gone = await page.evaluate((id) => window.api.library.get(id), packId)
ok(gone === null, '删除后包里已不存在', gone)

console.log('\nerrors:', JSON.stringify(errors, null, 1))
console.log(fail === 0 ? '\n全部通过 ✅' : `\n${fail} 项失败 ❌`)
await browser.disconnect()
process.exit(fail === 0 ? 0 : 1)
