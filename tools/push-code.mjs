#!/usr/bin/env node
/**
 * 把应用源码推到 GitHub（走 Git Data API，因为本机 github.com 的 CONNECT 被代理拒）。
 *
 * 用法：
 *   GITHUB_TOKEN=ghp_xxx node tools/push-code.mjs                    # 默认 bytemonsterhub/lexiversex
 *   GITHUB_TOKEN=ghp_xxx node tools/push-code.mjs owner/repo --private
 *   GITHUB_TOKEN=ghp_xxx node tools/push-code.mjs --dry              # 只列清单，不推送
 *
 * 排除规则与 .gitignore 对齐（运行产物、用户数据、抓取中间产物、依赖），
 * 另外排除任何层级的 dist/ —— 官网构建产物已由 website/docs/ 承载。
 */
import { readFile, readdir, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const API = 'https://api.github.com'
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN

const argv = process.argv.slice(2)
const DRY = argv.includes('--dry')
const PRIVATE = argv.includes('--private')
const repoArg = argv.find((a) => !a.startsWith('--')) || 'bytemonsterhub/lexiversex'
const OWNER_ARG = repoArg.includes('/') ? repoArg.split('/')[0] : null
const REPO = repoArg.includes('/') ? repoArg.split('/')[1] : repoArg

/** 目录级排除：任意层级命中即跳过 */
const SKIP_DIRS = new Set([
  'node_modules',
  'out',
  'dist',
  'release',
  'data',
  'shots',
  '_probe',
  '.git',
  '.idea',
  '.vscode',
  '__pycache__',
  '.locales-parked'
])
const SKIP_FILES = new Set(['.DS_Store', 'Thumbs.db'])
const SKIP_EXT = ['.log']
/** 单文件上限：GitHub 的 blob 接口对 >100MB 会拒绝，这里提前挡住 */
const MAX_FILE = 90 * 1024 * 1024

if (!TOKEN && !DRY) {
  console.error('✗ 缺少 GITHUB_TOKEN 环境变量')
  process.exit(1)
}

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))

async function collect(dir, base = '') {
  const out = []
  const entries = await readdir(dir, { withFileTypes: true })
  for (const e of entries) {
    const abs = path.join(dir, e.name)
    const rel = base ? `${base}/${e.name}` : e.name
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue
      out.push(...(await collect(abs, rel)))
    } else if (e.isFile()) {
      if (SKIP_FILES.has(e.name)) continue
      if (SKIP_EXT.some((x) => e.name.endsWith(x))) continue
      const { size } = await stat(abs)
      if (size > MAX_FILE) {
        console.warn(`! 跳过超大文件 ${rel}（${(size / 1048576).toFixed(1)} MiB）`)
        continue
      }
      out.push({ rel, abs, size })
    }
  }
  return out
}

async function api(pathname, { method = 'GET', body, allow404 = false } = {}) {
  const res = await fetch(API + pathname, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'lexiversex-code-publisher',
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  })
  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = { raw: text }
  }
  if (!res.ok) {
    if (allow404 && res.status === 404) return null
    const err = new Error(`${method} ${pathname} → ${res.status} ${data?.message || text.slice(0, 200)}`)
    err.status = res.status
    err.data = data
    throw err
  }
  return data
}

async function headSha(owner) {
  for (const ref of ['heads/main', 'heads/master']) {
    try {
      const r = await api(`/repos/${owner}/${REPO}/git/ref/${ref}`)
      if (r?.object?.sha) return r.object.sha
    } catch (e) {
      if (e.status !== 404 && e.status !== 409) throw e
    }
  }
  return null
}

async function main() {
  const files = await collect(root)
  const totalMB = files.reduce((a, f) => a + f.size, 0) / 1048576
  console.log(`\n待提交 ${files.length} 个文件，合计 ${totalMB.toFixed(2)} MiB`)
  const big = files.filter((f) => f.size > 1024 * 1024).sort((a, b) => b.size - a.size)
  if (big.length) {
    console.log('超过 1 MiB 的文件：')
    for (const f of big) console.log(`  ${(f.size / 1048576).toFixed(1)} MiB  ${f.rel}`)
  }
  if (DRY) {
    console.log('\n（--dry：只列清单，未推送）')
    return
  }

  const me = await api('/user')
  const OWNER = OWNER_ARG || me.login
  console.log(`\n账号：${me.login}   目标仓库：${OWNER}/${REPO}`)

  let repo = await api(`/repos/${OWNER}/${REPO}`, { allow404: true })
  if (!repo) {
    repo = await api('/user/repos', {
      method: 'POST',
      body: {
        name: REPO,
        description: 'LexiVerse X 语穹 —— 英语训练桌面应用（阿亮同学）',
        private: PRIVATE,
        has_issues: true,
        has_wiki: false,
        has_projects: false,
        auto_init: false
      }
    })
    console.log(`✓ 已创建${PRIVATE ? '私有' : '公开'}仓库 ${repo.full_name}`)
  } else {
    console.log(`· 仓库已存在 ${repo.full_name}（${repo.private ? '私有' : '公开'}），追加提交`)
  }

  // 空仓库要先有 main 分支，否则 git/blobs 返回 409
  if (!(await headSha(OWNER))) {
    console.log('· 空仓库，先落一个初始提交')
    await api(`/repos/${OWNER}/${REPO}/contents/README.md`, {
      method: 'PUT',
      body: {
        message: 'chore: 初始化仓库',
        content: Buffer.from('# LexiVerse X\n\n占位提交，随后由 tools/push-code.mjs 覆盖。\n').toString('base64'),
        branch: 'main'
      }
    })
  }

  // 上传 blob（并发 6）
  console.log(`↑ 上传 ${files.length} 个 blob…`)
  const tree = new Array(files.length)
  let cursor = 0
  let done = 0
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (cursor < files.length) {
        const i = cursor++
        const { rel, abs } = files[i]
        const content = (await readFile(abs)).toString('base64')
        const blob = await api(`/repos/${OWNER}/${REPO}/git/blobs`, {
          method: 'POST',
          body: { content, encoding: 'base64' }
        })
        tree[i] = { path: rel, mode: '100644', type: 'blob', sha: blob.sha }
        done += 1
        if (done % 10 === 0 || done === files.length) process.stdout.write(`  ${done}/${files.length}\n`)
      }
    })
  )

  const newTree = await api(`/repos/${OWNER}/${REPO}/git/trees`, { method: 'POST', body: { tree } })
  const parent = await headSha(OWNER)
  const stamp = new Date().toISOString().replace('T', ' ').slice(0, 16)
  const commit = await api(`/repos/${OWNER}/${REPO}/git/commits`, {
    method: 'POST',
    body: {
      message: parent ? `chore: 同步源码 (${stamp})` : 'feat: LexiVerse X 源码首版',
      tree: newTree.sha,
      parents: parent ? [parent] : []
    }
  })

  if (parent) {
    await api(`/repos/${OWNER}/${REPO}/git/refs/heads/main`, {
      method: 'PATCH',
      body: { sha: commit.sha, force: true }
    })
  } else {
    await api(`/repos/${OWNER}/${REPO}/git/refs`, {
      method: 'POST',
      body: { ref: 'refs/heads/main', sha: commit.sha }
    })
  }
  await api(`/repos/${OWNER}/${REPO}`, { method: 'PATCH', body: { default_branch: 'main' } }).catch(
    () => {}
  )

  console.log(`✓ 已提交 ${commit.sha.slice(0, 7)} → main`)
  console.log(`  仓库：${repo.html_url}\n`)
}

main().catch((e) => {
  console.error(`\n✗ ${e.message}`)
  if (e.data?.errors) console.error(JSON.stringify(e.data.errors, null, 2))
  process.exit(1)
})
