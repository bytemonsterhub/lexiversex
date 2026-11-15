#!/usr/bin/env node
/**
 * 把打包好的 exe 作为 GitHub Release 资源上传，
 * 让官网的「下载」按钮指向真实可用的安装包。
 *
 * 用 https://github.com/<o>/<r>/releases/latest/download/<文件名> 这个稳定地址，
 * 以后换版本只要用同名资源重新上传，官网不用改。
 *
 * 用法：
 *   GITHUB_TOKEN=ghp_xxx node tools/upload-release.mjs
 *   GITHUB_TOKEN=ghp_xxx node tools/upload-release.mjs --tag v0.1.0 --file dist/LexiVerseX-0.1.0.exe
 *
 * token 需要 repo 权限里的 Contents: Read and write（建 release / 传资源）。
 */
import fs from 'node:fs'
import path from 'node:path'

const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN
const OWNER = 'bytemonsterhub'
const REPO = 'lexiversex-website'

const argv = process.argv.slice(2)
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
}

const TAG = arg('tag', 'v0.1.0')
const FILE = path.resolve(arg('file', `dist/LexiVerseX-${TAG.slice(1)}.exe`))
const ASSET_NAME = path.basename(FILE)
const VERSION = TAG.replace(/^v/, '')

if (!TOKEN) {
  console.error('✗ 缺少 GITHUB_TOKEN 环境变量')
  process.exit(1)
}
if (!fs.existsSync(FILE)) {
  console.error(`✗ 找不到安装包：${FILE}（先跑 npm run pack）`)
  process.exit(1)
}

const H = {
  Authorization: `Bearer ${TOKEN}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'lexiversex-release'
}

async function j(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { ...H, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${text.slice(0, 300)}`)
  return text ? JSON.parse(text) : null
}

/** 发布说明与产品定位保持一致：只说工具，不说题库 */
function releaseBody() {
  return [
    `## LexiVerse X 语穹 ${VERSION}`,
    '',
    'Windows 便携版，解压即用，不需要安装。',
    '',
    '**程序只提供工具，不内置任何第三方试题。**',
    '',
    '- 随包 14 个原创训练包 / 198 道题 / 36 个自建词条，覆盖四级、六级、考研、精练四座星港',
    '- 你自己的材料（试卷文字、PDF 里复制出来的文本）可以粘贴或批量导入，当场解析成能做的卷子',
    '- 完全离线：做题、背词、解析、进度全部落在本地 `data/` 目录，没有账号，也没有云端同步',
    `- 体积约 ${(fs.statSync(FILE).size / 1024 / 1024).toFixed(0)} MB（含 21 MB 原创录音）`,
    '- 官网：https://bytemonsterhub.github.io/lexiversex-website/',
    '',
    '> 导入材料的著作权归原权利人，请仅限个人学习使用。'
  ].join('\n')
}

// 1. 建或取 release
let release
try {
  release = await j('GET', `https://api.github.com/repos/${OWNER}/${REPO}/releases/tags/${TAG}`)
  console.log(`· 复用已有 release ${TAG}`)
  // 说明文案跟着代码走，每次覆盖，避免旧口径留在页面上
  await j('PATCH', `https://api.github.com/repos/${OWNER}/${REPO}/releases/${release.id}`, {
    name: `LexiVerse X ${VERSION}`,
    body: releaseBody()
  })
  console.log('· 已刷新发布说明')
} catch {
  release = await j('POST', `https://api.github.com/repos/${OWNER}/${REPO}/releases`, {
    tag_name: TAG,
    name: `LexiVerse X ${VERSION}`,
    body: releaseBody(),
    draft: false,
    prerelease: false
  })
  console.log(`✓ 已创建 release ${TAG}`)
}

// 2. 同名资源先删掉，避免重传冲突
for (const a of release.assets || []) {
  if (a.name === ASSET_NAME) {
    await j('DELETE', `https://api.github.com/repos/${OWNER}/${REPO}/releases/assets/${a.id}`)
    console.log(`· 已删除旧资源 ${a.name}`)
  }
}

// 3. 上传
const { size } = fs.statSync(FILE)
console.log(`↑ 上传 ${ASSET_NAME}（${(size / 1024 / 1024).toFixed(1)} MiB）…`)
const t0 = Date.now()

const res = await fetch(
  `https://uploads.github.com/repos/${OWNER}/${REPO}/releases/${release.id}/assets?name=${encodeURIComponent(ASSET_NAME)}`,
  {
    method: 'POST',
    headers: {
      ...H,
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(size)
    },
    body: fs.createReadStream(FILE),
    duplex: 'half',
    signal: AbortSignal.timeout(900000)
  }
)

const text = await res.text()
if (!res.ok) {
  console.error(`✗ 上传失败 ${res.status}: ${text.slice(0, 400)}`)
  process.exit(1)
}

const asset = JSON.parse(text)
const secs = ((Date.now() - t0) / 1000).toFixed(1)
console.log(`✓ 上传完成，耗时 ${secs}s，${(size / 1024 / 1024 / Number(secs)).toFixed(2)} MB/s`)
console.log(`  稳定下载地址：https://github.com/${OWNER}/${REPO}/releases/latest/download/${ASSET_NAME}`)
console.log(`  API 直链：${asset.browser_download_url}`)
