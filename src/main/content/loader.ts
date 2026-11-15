/**
 * 内容包加载。
 *
 * 两个来源：
 *  1. `builtin/content/*.json` —— 随程序分发的原创训练包（只读）
 *  2. `data/content/*.json`    —— 用户可见、可增删的工作副本
 *
 * 首次启动把 builtin 复制一份到 data/content，之后一律读工作副本。
 * 这样用户能自己导入/删除内容包，而升级程序时不会被覆盖掉他的改动。
 */
import { app } from 'electron'
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { Pack } from '@shared/types'
import { contentDir } from '../paths'
import { validatePack } from './validate'

let cache = new Map<string, Pack>()
let loaded = false

/** 随包携带的原创内容包目录 */
function builtinDir(): string {
  const base = app.isPackaged ? process.resourcesPath : app.getAppPath()
  return join(base, 'builtin', 'content')
}

/**
 * 把内置内容包同步到工作目录。
 *
 * 不能只在「目录为空」时铺：程序升级带来新内容包时，老用户永远拿不到。
 * 所以逐个文件比对（内置包是产品内容，以随包版本为准）：
 *  - 工作目录没有 → 复制过去
 *  - 有，内容一致 → 跳过（绝大多数情况，只比对字符串，不做 JSON.parse）
 *  - 有，内容不同，且副本不是用户导入的 → 用随包版本覆盖（题库更新靠这条）
 *  - 有，但被标成「用户导入」→ 只补缺失的 `station`、把 `meta.author` 改成内置署名。
 *    早期随包分发的包曾被当成用户导入件，老副本得跟着改口，否则训练库里会
 *    一直挂着一颗「可删除」的 ×（删了下次启动又回来）。用户自己导入的包一律不覆盖。
 */
export function seedBuiltin(): { copied: number; updated: number; migrated: number } {
  const target = contentDir()
  const source = builtinDir()
  if (!existsSync(source)) {
    console.warn(`[content] 未找到内置内容目录: ${source}`)
    return { copied: 0, updated: 0, migrated: 0 }
  }

  let copied = 0
  let updated = 0
  let migrated = 0
  for (const name of readdirSync(source)) {
    if (!name.endsWith('.json')) continue
    const from = join(source, name)
    const to = join(target, basename(name))

    if (!existsSync(to)) {
      copyFileSync(from, to)
      copied += 1
      continue
    }

    try {
      // 先比字符串：绝大多数副本与随包版本逐字节相同，省掉 JSON.parse 的开销
      const mineRaw = readFileSync(to, 'utf8')
      if (mineRaw === readFileSync(from, 'utf8')) continue

      if (!mineRaw.includes('"author": "用户导入"')) {
        copyFileSync(from, to)
        updated += 1
        continue
      }

      // 用户导入的包不能覆盖，只做字段级修补
      const mine = JSON.parse(mineRaw) as Record<string, unknown>
      const theirs = JSON.parse(readFileSync(from, 'utf8')) as Record<string, unknown>
      let touched = false

      if (mine.station === undefined && theirs.station !== undefined) {
        mine.station = theirs.station
        if (theirs.series !== undefined && mine.series === undefined) mine.series = theirs.series
        touched = true
      }

      const mineMeta = mine.meta as Record<string, unknown> | undefined
      const theirsMeta = theirs.meta as Record<string, unknown> | undefined
      if (
        mine.id === theirs.id &&
        mineMeta &&
        theirsMeta &&
        theirsMeta.author !== undefined &&
        theirsMeta.author !== '用户导入'
      ) {
        mineMeta.author = theirsMeta.author
        touched = true
      }

      if (!touched) continue
      writeFileSync(to, JSON.stringify(mine, null, 2) + '\n', 'utf8')
      migrated += 1
    } catch (err) {
      console.error(`[content] 同步失败 ${name}`, err)
    }
  }
  return { copied, updated, migrated }
}

function loadOne(file: string): Pack | null {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    const got = validatePack(raw)
    if ('error' in got) {
      console.error(`[content] 跳过 ${basename(file)}：${got.error}`)
      return null
    }
    return got.pack
  } catch (err) {
    console.error(`[content] 解析失败 ${basename(file)}`, err)
    return null
  }
}

export function loadAll(force = false): Pack[] {
  if (loaded && !force) return [...cache.values()]

  const dir = contentDir()
  const next = new Map<string, Pack>()
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue
    const pack = loadOne(join(dir, name))
    if (pack) next.set(pack.id, pack)
  }

  cache = next
  loaded = true
  return [...cache.values()]
}

export function getPack(id: string): Pack | null {
  loadAll()
  return cache.get(id) ?? null
}

export function invalidate(): void {
  loaded = false
}
