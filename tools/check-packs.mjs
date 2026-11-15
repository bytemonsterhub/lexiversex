/**
 * 内容包体检：结构、答案、引用、音频文件是否都在。
 * 用法：node tools/check-packs.mjs
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const DIR = path.join(ROOT, 'builtin', 'content')
const AUDIO = path.join(ROOT, 'builtin', 'audio')

let problems = 0
const fail = (msg) => {
  console.log('  ✗ ' + msg)
  problems += 1
}

for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith('.json'))) {
  const pack = JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8'))
  const qs = pack.questions ?? []
  const ps = pack.passages ?? []
  console.log(`\n== ${file}：${ps.length} 材料 / ${qs.length} 题 / station=${pack.station}`)

  const ids = new Set()
  for (const q of qs) {
    if (ids.has(q.id)) fail(`题目 id 重复 ${q.id}`)
    ids.add(q.id)
    if (!q.stem) fail(`${q.id} 缺题干`)
    if (q.kind === 'single' || q.kind === 'multi') {
      const keys = (q.options ?? []).map((o) => o.key)
      if (keys.length < 2) fail(`${q.id} 选项不足`)
      const ans = Array.isArray(q.answer) ? q.answer : [q.answer]
      for (const a of ans) if (!keys.includes(a)) fail(`${q.id} 答案 ${a} 不在选项内`)
      const texts = (q.options ?? []).map((o) => o.text)
      if (new Set(texts).size !== texts.length) fail(`${q.id} 选项文本重复`)
      if (keys.length !== new Set(keys).size) fail(`${q.id} 选项键重复`)
    }
    if (!q.explain) fail(`${q.id} 缺解析`)
  }

  const referenced = new Set()
  for (const p of ps) {
    if (!p.blocks?.length) fail(`${p.id} 没有正文`)
    for (const id of p.questionIds ?? []) {
      if (!ids.has(id)) fail(`${p.id} 引用了不存在的题 ${id}`)
      referenced.add(id)
    }
    if (p.audio) {
      if (!fs.existsSync(path.join(AUDIO, p.audio))) fail(`${p.id} 音频缺失 ${p.audio}`)
      if (p.kind !== 'dialog') fail(`${p.id} 有音频但不是对话材料`)
    } else if (p.kind === 'dialog' && pack.id.startsWith('listen-')) {
      fail(`${p.id} 听力包里的对话没有音频`)
    }
  }

  const orphan = qs.filter((q) => !referenced.has(q.id)).map((q) => q.id)
  // 纯题包（词汇、语法、翻译）本来就不挂材料，只有带材料的包才要求全部被引用
  if (ps.length && orphan.length) fail(`有题目没被任何材料引用：${orphan.join(', ')}`)
}

// 反过来检查音频有没有被内容包用到
const used = new Set()
for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith('.json'))) {
  const pack = JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8'))
  for (const p of pack.passages ?? []) if (p.audio) used.add(p.audio)
}
const onDisk = fs.readdirSync(AUDIO).filter((f) => f.endsWith('.mp3'))
const unused = onDisk.filter((f) => !used.has(f))
if (unused.length) {
  console.log(`\n⚠ 未被打包引用的音频 ${unused.length} 个：${unused.join(', ')}`)
}

console.log(`\n问题总数：${problems}`)
process.exit(problems ? 1 : 0)
