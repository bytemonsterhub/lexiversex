/**
 * 下载选定的公版对话录音并压缩，供内置听力包使用。
 *
 * 站点对 mp3 直链做了防盗链，必须带 Referer 才能拿到（否则 403）。
 * 原始音频 192kbps 立体声、每段约 3 分钟 4MB，转 32kbps 单声道后约 0.7MB，
 * 语音内容听不出差别，24 段合计约 17MB。
 *
 * 用法：node tools/build-audio.mjs
 * 产物：builtin/audio/*.mp3、_probe/audio-index.json（时长/大小）
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = process.cwd()
const OUT = path.join(ROOT, 'builtin', 'audio')
const TMP = path.join(ROOT, '_probe', 'audio-raw')
fs.mkdirSync(OUT, { recursive: true })
fs.mkdirSync(TMP, { recursive: true })

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, '_probe', 'manifest.json'), 'utf8'))
const bySlug = new Map(manifest.map((p) => [p.slug, p]))

/** 选入内置听力包的篇目 */
const PICK = [
  // 卷一 · 校园生活（cet4）
  'everyday-conversations-are-you-homesick-audio-2',
  'everyday-conversations-taking-study-break-audio',
  'everyday-conversations-college-interview',
  'everyday-conversations-writing-college-essay',
  'everyday-conversations-apply-to-u-s-college-audio',
  'everyday-conversations-tell-internship',
  'everyday-conversations-lets-volunteer',
  'everyday-conversations-cultural-communities',
  // 卷二 · 日常场景（cet4）
  'everyday-conversations-weather',
  'everyday-conversations-healthy-eating',
  'everyday-conversations-lets-go-restaurant-audio',
  'everyday-conversations-drinking-water',
  'everyday-conversations-want-win-car',
  'everyday-conversations-how-do-i-get-to',
  'everyday-conversations-winter-activities-audio',
  'everyday-conversations-holidays-in-u-s-audio',
  // 卷三 · 文化旅行（cet6）
  'everyday-conversations-lets-go-to-museum',
  'everyday-conversations-going-soccer-game-audio',
  'everyday-conversations-take-class-learn-culture-audio',
  'everyday-conversations-christmas-traditions',
  'everyday-conversations-about-ocean',
  'everyday-conversations-diamonds-in-arkansas',
  'everyday-conversations-thanksgiving-u-s-audio',
  'everyday-conversations-business-of-seafood'
]

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

function download(url, out, referer) {
  if (fs.existsSync(out) && fs.statSync(out).size > 50000) return true
  // curl 自己会读 HTTPS_PROXY，显式加 -x 反而和沙箱代理打架
  const args = ['-sL', '-m', '90', '-A', UA, '-e', referer, '-o', out, url]
  try {
    execFileSync('curl', args, { stdio: 'ignore' })
    return fs.existsSync(out) && fs.statSync(out).size > 50000
  } catch {
    return false
  }
}

const idx = []
let missing = 0
for (const slug of PICK) {
  const p = bySlug.get(slug)
  if (!p) {
    console.log('  清单里没有:', slug)
    missing += 1
    continue
  }
  const name = slug.replace(/^everyday-conversations-/, '').replace(/-audio(-\d)?$/, '')
  const raw = path.join(TMP, `${name}.mp3`)
  const mp3 = path.join(OUT, `${name}.mp3`)

  // 页面里写的是 share.america.gov，但那个域名在本机不可达；
  // archive-share 镜像存的是同一批文件，换域名即可。
  const url = p.mp3.replace('https://share.america.gov/', 'https://archive-share.america.gov/')

  if (!download(url, raw, p.url)) {
    console.log('  下载失败:', slug, url)
    missing += 1
    continue
  }

  if (!fs.existsSync(mp3)) {
    // 32kbps 单声道：语音够用，体积是原始的 1/6
    execFileSync('ffmpeg', [
      '-y', '-v', 'error',
      '-i', raw,
      '-ac', '1',
      '-ar', '24000',
      '-b:a', '32k',
      '-map_metadata', '-1',
      mp3
    ])
  }

  const probe = execFileSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=nw=1:nk=1',
    mp3
  ])
    .toString()
    .trim()
  const dur = Math.round(Number(probe))
  const size = fs.statSync(mp3).size
  idx.push({ slug, name, file: `${name}.mp3`, duration: dur, bytes: size })
  console.log(`  ${name.padEnd(38)} ${String(dur).padStart(3)}s  ${(size / 1024).toFixed(0)}KB`)
}

fs.writeFileSync(path.join(ROOT, '_probe', 'audio-index.json'), JSON.stringify(idx, null, 2))
const total = idx.reduce((n, x) => n + x.bytes, 0)
console.log(`\n音频 ${idx.length} 段，合计 ${(total / 1024 / 1024).toFixed(1)}MB，失败 ${missing}`)
