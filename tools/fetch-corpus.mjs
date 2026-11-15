/**
 * 抓取美国国务院 ShareAmerica「Everyday Conversations」公版语料。
 *
 * 版权：该系列由美国国务院教育与文化事务局编写，属美国政府作品（公有领域），
 * 页面明示可作教育及商业用途再版。我们只取「对话正文 + 真人录音」，
 * 不取页面图片（多为 AP / Reuters 等通讯社版权）。
 *
 * 用法：node tools/fetch-corpus.mjs [--refresh]
 * 产物：_probe/pages/*.html、_probe/manifest.json
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const ROOT = process.cwd()
const PAGES = path.join(ROOT, '_probe', 'pages')
const REFRESH = process.argv.includes('--refresh')
fs.mkdirSync(PAGES, { recursive: true })

function curl(url, out) {
  if (!REFRESH && fs.existsSync(out) && fs.statSync(out).size > 2000) return true
  const args = ['-sL', '-m', '40', '-A', UA, '-o', out]
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy
  if (proxy) args.push('-x', proxy)
  args.push(url)
  try {
    execFileSync('curl', args, { stdio: 'ignore' })
    return fs.existsSync(out) && fs.statSync(out).size > 2000
  } catch {
    return false
  }
}

const ENT = [
  [/&nbsp;/g, ' '],
  [/&amp;/g, '&'],
  [/&quot;/g, '"'],
  [/&#0?39;|&#x27;|&apos;/g, "'"],
  [/&#8217;|&rsquo;/g, '\u2019'],
  [/&#8216;|&lsquo;/g, '\u2018'],
  [/&#8220;|&ldquo;/g, '\u201c'],
  [/&#8221;|&rdquo;/g, '\u201d'],
  [/&#8212;|&mdash;/g, '\u2014'],
  [/&#8211;|&ndash;/g, '\u2013'],
  [/&#8230;|&hellip;/g, '\u2026']
]

function text(html) {
  let s = html.replace(/<[^>]+>/g, ' ')
  for (const [re, to] of ENT) s = s.replace(re, to)
  return s.replace(/\s+/g, ' ').trim()
}

/** 抓索引页（含分页） */
const indexPages = []
for (let p = 1; p <= 8; p += 1) {
  const url =
    p === 1
      ? 'https://archive-share.america.gov/topics/everyday-conversations/index.html'
      : `https://archive-share.america.gov/topics/everyday-conversations/page/${p}/index.html`
  const out = path.join(PAGES, `_index-${p}.html`)
  if (!curl(url, out)) break
  indexPages.push({ out, url })
}
console.log('索引页:', indexPages.length)

const articleUrls = new Set()
for (const { out, url: pageUrl } of indexPages) {
  const html = fs.readFileSync(out, 'utf8')
  for (const m of html.matchAll(/href="([^"]+)"/g)) {
    let u
    try {
      u = new URL(m[1], pageUrl).href
    } catch {
      continue
    }
    if (!/^https:\/\/archive-share\.america\.gov\//.test(u)) continue
    if (!/\/everyday-conversations[a-z0-9-]*\/index\.html$/.test(u)) continue
    if (/\/topics\//.test(u)) continue
    articleUrls.add(u.split('#')[0])
  }
}
console.log('候选:', articleUrls.size)

/** 去掉广告、脚本、图注等噪声，把 div 当成段落边界 */
function clean(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<figure[\s\S]*?<\/figure>/gi, '')
    .replace(/<table[\s\S]*?<\/table>/gi, '')
    .replace(/<div[^>]*class="[^"]*td-a-rec[^"]*"[\s\S]*?<\/div>/gi, '')
    .replace(/<aside[\s\S]*?<\/aside>/gi, '')
    .replace(/<div[^>]*>/gi, '</p><p>')
    .replace(/<\/div>/gi, '</p><p>')
}

const SPEAKER = /^(\p{Lu}[\p{L} .'\u2019-]{0,14}):\s*(.+)$/u

function parseDialog(html) {
  const body = clean(html)

  const paras = [...body.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)]
    .map((m) => text(m[1]))
    .filter((t) => t.length > 1)

  // 不同文章的排版不一样：有的用 <p><strong>Name:</strong>，有的就是
  // <p>Name: ...</p>，所以不能靠标签定位正文，改为「取最长的连续对话片段」，
  // 页面导航、导语、词汇讲解这些噪声会自然被切掉。
  const runs = []
  let cur = []
  let stopped = false

  for (const raw of paras) {
    if (/^(Now let|Ready to learn|Our materials|Photo|Image|Credit|Language notes)/i.test(raw)) {
      stopped = true
    }
    if (stopped && cur.length) break

    const m = raw.match(SPEAKER)
    if (m) {
      const said = m[2].trim()
      if (said.length < 2 || /^(https?:|\/\/)/.test(said)) continue
      cur.push({ speaker: m[1].trim(), text: said })
      continue
    }

    if (cur.length) {
      const prev = cur[cur.length - 1]
      // 被广告 div 切断的续句：上句没有句末标点，说明还没说完
      if (!/[.?!]["')\u201d]?$/.test(prev.text) && raw.length > 0) {
        prev.text = `${prev.text} ${raw}`.replace(/\s+/g, ' ')
        continue
      }
      runs.push(cur)
      cur = []
    }
  }
  if (cur.length) runs.push(cur)

  runs.sort((a, b) => b.length - a.length)
  return runs[0] ?? []
}

const manifest = []
let skipped = 0
for (const url of articleUrls) {
  const slug = (url.match(/america\.gov\/([^/]+)\/index\.html/) || [, ''])[1]
  if (!slug) continue
  const out = path.join(PAGES, `${slug}.html`)
  if (!curl(url, out)) {
    skipped += 1
    continue
  }
  const html = fs.readFileSync(out, 'utf8')
  const mp3s = [...new Set([...html.matchAll(/https?:\/\/[^"'\s<>]+\.mp3/g)].map((m) => m[0]))]
  const dialog = parseDialog(html)
  if (!mp3s.length || dialog.length < 4) {
    skipped += 1
    continue
  }

  // 词汇表条目也写成 "Word: 释义"，但只出现一次；真人说话人通常反复出现。
  // 例外：对话开头那个人可能只出现一次（别人接话后就退场），必须保留，
  // 否则整段对话会缺头。
  const freq = new Map()
  for (const l of dialog) freq.set(l.speaker, (freq.get(l.speaker) || 0) + 1)
  const keep = new Set([...freq].filter(([, n]) => n >= 2).map(([k]) => k))
  if (dialog.length) keep.add(dialog[0].speaker)
  const cleaned = dialog.filter((l) => keep.has(l.speaker))
  if (cleaned.length < 4 || keep.size < 2) {
    skipped += 1
    continue
  }

  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)
  const title = h1 ? text(h1[1]) : slug
  manifest.push({
    slug,
    title,
    url,
    mp3: mp3s[0],
    speakers: [...keep],
    lines: cleaned.length,
    dialog: cleaned
  })
  console.log(`  OK ${slug} | ${cleaned.length} 句 | ${keep.size} 人`)
}

fs.writeFileSync(path.join(ROOT, '_probe', 'manifest.json'), JSON.stringify(manifest, null, 2))
console.log(`\n可用: ${manifest.length}  跳过: ${skipped}`)
