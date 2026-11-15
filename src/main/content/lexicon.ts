/**
 * 词网数据。
 *
 * 和内容包一样走「内置 → 工作副本」两段式：用户能改 `data/lexicon.json` 加自己的词，
 * 升级程序不会覆盖掉他的改动。
 */
import { app } from 'electron'
import { copyFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Lexicon, LexiWord } from '@shared/types'
import { dataRoot } from '../paths'

let cache: Lexicon | null = null

function builtinFile(): string {
  const base = app.isPackaged ? process.resourcesPath : app.getAppPath()
  return join(base, 'builtin', 'lexicon.json')
}

function workFile(): string {
  return join(dataRoot(), 'lexicon.json')
}

/** 工作副本不存在时从内置文件铺一份；用户删了也能自愈 */
export function seedLexicon(): void {
  const target = workFile()
  if (existsSync(target)) return
  const source = builtinFile()
  if (!existsSync(source)) {
    console.warn(`[lexicon] 未找到内置词库: ${source}`)
    return
  }
  try {
    copyFileSync(source, target)
  } catch (err) {
    console.error('[lexicon] 铺开词库失败', err)
  }
}

export function loadLexicon(force = false): Lexicon {
  if (cache && !force) return cache
  try {
    const raw = JSON.parse(readFileSync(workFile(), 'utf8')) as Partial<Lexicon>
    const words: LexiWord[] = Array.isArray(raw.words) ? (raw.words as LexiWord[]) : []
    cache = {
      themes: Array.isArray(raw.themes) ? raw.themes : [],
      // 只保留字段齐全的词条，缺字段的直接跳过，不让一个坏条目把整页搞崩
      words: words.filter(
        (w) => w && typeof w.word === 'string' && typeof w.meaning === 'string'
      )
    }
  } catch (err) {
    console.error('[lexicon] 读取失败', err)
    cache = { themes: [], words: [] }
  }
  return cache
}
