/**
 * 用户数据仓储。
 *
 * 一次性读入内存、改动后整份写回。数据量小（几千条），换来的是极简与可备份 ——
 * 整个 user/ 目录拷走就是完整迁移。
 */
import { join } from 'node:path'
import type { AnswerMap, Attempt, AttemptResult, Settings } from '@shared/types'
import { DEFAULT_SETTINGS } from '@shared/types'
import { userDir } from '../paths'
import { readJson, writeJson } from './json-file'

export interface WrongRecord {
  questionId: string
  packId: string
  wrongCount: number
  lastWrongAt: string
  mastered: boolean
}

export interface FavoriteRecord {
  questionId: string
  packId: string
  createdAt: string
}

export interface NoteRecord {
  questionId: string
  packId: string
  text: string
  updatedAt: string
}

interface UserDb {
  settings: Settings
  attempts: Attempt[]
  wrong: WrongRecord[]
  favorites: FavoriteRecord[]
  notes: NoteRecord[]
}

let db: UserDb | null = null

function file(): string {
  return join(userDir(), 'state.json')
}

function open(): UserDb {
  if (db) return db
  const loaded = readJson<Partial<UserDb>>(file(), {})
  db = {
    settings: { ...DEFAULT_SETTINGS, ...(loaded.settings ?? {}) },
    attempts: Array.isArray(loaded.attempts) ? loaded.attempts : [],
    wrong: Array.isArray(loaded.wrong) ? loaded.wrong : [],
    favorites: Array.isArray(loaded.favorites) ? loaded.favorites : [],
    notes: Array.isArray(loaded.notes) ? loaded.notes : []
  }
  return db
}

function persist(): void {
  if (db) writeJson(file(), db)
}

// ---- 设置 --------------------------------------------------------------------

export function getSettings(): Settings {
  return { ...open().settings }
}

export function saveSettings(next: Settings): Settings {
  const state = open()
  state.settings = {
    theme: next.theme === 'light' ? 'light' : 'dark',
    fontSize: Math.min(24, Math.max(12, Math.round(next.fontSize) || DEFAULT_SETTINGS.fontSize)),
    showTranslation: Boolean(next.showTranslation),
    instantFeedback: Boolean(next.instantFeedback)
  }
  persist()
  return { ...state.settings }
}

// ---- 练习记录 ----------------------------------------------------------------

export function listAttempts(packId?: string): Attempt[] {
  const all = open().attempts
  return (packId ? all.filter((a) => a.packId === packId) : [...all]).sort((a, b) =>
    a.startedAt < b.startedAt ? 1 : -1
  )
}

export function createAttempt(packId: string): Attempt {
  const state = open()
  const attempt: Attempt = {
    id: `${packId}-${Date.now().toString(36)}`,
    packId,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    answers: {},
    graded: 0,
    total: 0,
    correct: 0
  }
  state.attempts.push(attempt)
  persist()
  return attempt
}

/** 暂存作答，不判分；用户关掉程序也不丢 */
export function saveDraft(packId: string, answers: AnswerMap): void {
  const state = open()
  const draft = state.attempts.find((a) => a.packId === packId && a.finishedAt === null)
  if (draft) {
    draft.answers = answers
    persist()
  }
}

export function finishAttempt(
  packId: string,
  answers: AnswerMap,
  total: number,
  correct: number,
  accuracy: number,
  results: AttemptResult[]
): void {
  const state = open()
  // createAttempt 写入的也是同一个 db 单例，返回对象即数组里的那一条
  let attempt = state.attempts.find((a) => a.packId === packId && a.finishedAt === null)
  if (!attempt) attempt = createAttempt(packId)
  attempt.answers = answers
  attempt.finishedAt = new Date().toISOString()
  attempt.graded = correct
  attempt.total = total
  attempt.correct = correct
  attempt.accuracy = accuracy
  attempt.results = results
  persist()
}

/** 每包最好正确率与最近练习时间，用于题库列表 */
export function packProgress(): Map<string, { best: number | null; last: string | null }> {
  const out = new Map<string, { best: number | null; last: string | null }>()
  for (const a of open().attempts) {
    if (!a.finishedAt || a.total === 0) continue
    const acc = a.accuracy ?? a.correct / a.total
    const cur = out.get(a.packId) ?? { best: null, last: null }
    out.set(a.packId, {
      best: cur.best === null ? acc : Math.max(cur.best, acc),
      last: cur.last && cur.last > a.finishedAt ? cur.last : a.finishedAt
    })
  }
  return out
}

// ---- 错题 --------------------------------------------------------------------

export function recordWrong(questionId: string, packId: string): void {
  const state = open()
  const hit = state.wrong.find((w) => w.questionId === questionId)
  if (hit) {
    hit.wrongCount += 1
    hit.lastWrongAt = new Date().toISOString()
    hit.mastered = false
  } else {
    state.wrong.push({
      questionId,
      packId,
      wrongCount: 1,
      lastWrongAt: new Date().toISOString(),
      mastered: false
    })
  }
  persist()
}

export function recordCorrect(questionId: string): void {
  const state = open()
  const hit = state.wrong.find((w) => w.questionId === questionId)
  if (hit) hit.mastered = true
  persist()
}

export function listWrong(): WrongRecord[] {
  return [...open().wrong].sort((a, b) => {
    if (a.mastered !== b.mastered) return a.mastered ? 1 : -1
    return a.lastWrongAt < b.lastWrongAt ? 1 : -1
  })
}

export function setMastered(questionId: string, mastered: boolean): void {
  const state = open()
  const hit = state.wrong.find((w) => w.questionId === questionId)
  if (hit) {
    hit.mastered = mastered
    persist()
  }
}

// ---- 收藏 --------------------------------------------------------------------

export function listFavorites(): FavoriteRecord[] {
  return [...open().favorites].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

/** 返回切换后的状态：true 表示已收藏 */
export function toggleFavorite(questionId: string, packId: string): boolean {
  const state = open()
  const i = state.favorites.findIndex((f) => f.questionId === questionId)
  if (i >= 0) {
    state.favorites.splice(i, 1)
    persist()
    return false
  }
  state.favorites.push({ questionId, packId, createdAt: new Date().toISOString() })
  persist()
  return true
}

export function isFavorite(questionId: string): boolean {
  return open().favorites.some((f) => f.questionId === questionId)
}

// ---- 笔记 --------------------------------------------------------------------

export function listNotes(): NoteRecord[] {
  return [...open().notes].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
}

export function saveNote(questionId: string, packId: string, text: string): void {
  const state = open()
  const hit = state.notes.find((n) => n.questionId === questionId)
  const trimmed = text.trim()
  if (!trimmed) {
    if (hit) state.notes.splice(state.notes.indexOf(hit), 1)
    persist()
    return
  }
  if (hit) {
    hit.text = trimmed
    hit.updatedAt = new Date().toISOString()
  } else {
    state.notes.push({
      questionId,
      packId,
      text: trimmed,
      updatedAt: new Date().toISOString()
    })
  }
  persist()
}

// ---- 内容包删除后的清理 --------------------------------------------------------

/**
 * 清掉某个内容包留下的全部用户数据。
 *
 * 用户导入一份真题、练过、再删掉这套卷时，如果只删 json 文件，轨道页的「最近练习」
 * 会留一条标题是原始 packId 的记录，点进去是「找不到内容包」；错题本/收藏里也会
 * 出现指向不存在题目的条目。跟着一起清掉才是符合直觉的结果。
 */
export function purgePack(packId: string): void {
  const state = open()
  const before =
    state.attempts.length + state.wrong.length + state.favorites.length + state.notes.length
  state.attempts = state.attempts.filter((a) => a.packId !== packId)
  state.wrong = state.wrong.filter((w) => w.packId !== packId)
  state.favorites = state.favorites.filter((f) => f.packId !== packId)
  state.notes = state.notes.filter((n) => n.packId !== packId)
  const after =
    state.attempts.length + state.wrong.length + state.favorites.length + state.notes.length
  if (after !== before) persist()
}
