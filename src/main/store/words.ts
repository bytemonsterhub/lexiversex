/**
 * 词卡仓储：背单词与默写共用一份学习进度。
 *
 * 为什么两种模式共用一份数据：用户现实里就是混着学的 ——  flashcards 记住的词
 * 未必写得出来，默写错过的词也该在闪卡里反复出现。分成两套进度只会让「到底
 * 掌握没掌握」变成两个互相矛盾的答案。
 *
 * 存储和别的用户数据一样走 `data/user/` 的 JSON，整目录拷走就能迁移。
 * 只记「碰过的词」：整份词表没必要一上来全写盘，否则「新词」筛选会立刻失效。
 */
import { join } from 'node:path'
import type {
  DrillCard,
  DrillGrade,
  DrillMode,
  DrillQueue,
  DrillStats,
  SpellResult,
  WordCard
} from '@shared/types'
import { MAX_STAGE, clampStage, dueAtFor, judgeSpelling, nextStage } from '@shared/word-drill'
import { loadExamWords } from '../content/exam-words'
import { userDir } from '../paths'
import { readJson, writeJson } from './json-file'

/** 一次最多发多少张牌：再多界面上也做不完，还会把整份 JSON 来回搬 */
const MAX_LIMIT = 120
/** 错词队列的权重：默写写错比闪卡自评不认识更值得重来 */
const WRONG_WEIGHT = 2

interface TodayCounter {
  /** YYYY-MM-DD，用来判断是否跨天 */
  date: string
  reviewed: number
  known: number
  spelled: number
}

interface WordsDb {
  cards: Record<string, WordCard>
  today: TodayCounter
  updatedAt: number
}

/** 词表里的静态信息，运行期从 lexicon 现算，不落盘 */
interface WordMeta {
  word: string
  pos: string
  def: string
  cefr: string
  count: number
  rank: number
  /** 主词表 key（等级最低的那个主题） */
  exam: string
  /** 所有归属主题的中文名 */
  exams: string[]
  /** 所有归属主题的 key，筛选用 */
  examKeys: string[]
}

let db: WordsDb | null = null
let index: Map<string, WordMeta> | null = null

function file(): string {
  return join(userDir(), 'words.json')
}

function todayKey(now = Date.now()): string {
  const d = new Date(now)
  const m = `${d.getMonth() + 1}`.padStart(2, '0')
  const day = `${d.getDate()}`.padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

function blankToday(): TodayCounter {
  return { date: todayKey(), reviewed: 0, known: 0, spelled: 0 }
}

function open(): WordsDb {
  if (db) return db
  const loaded = readJson<Partial<WordsDb>>(file(), {})
  const cards: Record<string, WordCard> = {}
  if (loaded.cards && typeof loaded.cards === 'object') {
    for (const [k, v] of Object.entries(loaded.cards)) {
      const got = sanitizeCard(k, v)
      if (got) cards[k] = got
    }
  }
  db = {
    cards,
    today: { ...blankToday(), ...(loaded.today ?? {}) },
    updatedAt: typeof loaded.updatedAt === 'number' ? loaded.updatedAt : Date.now()
  }
  // 跨天进来自动归零，省得每个读写点都判一次
  if (db.today.date !== todayKey()) db.today = blankToday()
  return db
}

/** 坏字段一律退回安全值：手改过 JSON 也不至于让队列算崩 */
function sanitizeCard(key: string, raw: unknown): WordCard | null {
  const v = raw as Partial<WordCard>
  if (!v || typeof v !== 'object') return null
  const word = typeof v.word === 'string' && v.word ? v.word : key
  return {
    word,
    stage: clampStage(Number(v.stage ?? 0)),
    dueAt: typeof v.dueAt === 'number' && Number.isFinite(v.dueAt) ? v.dueAt : null,
    seen: Math.max(0, Number(v.seen ?? 0) || 0),
    known: Math.max(0, Number(v.known ?? 0) || 0),
    lapses: Math.max(0, Number(v.lapses ?? 0) || 0),
    wrong: Math.max(0, Number(v.wrong ?? 0) || 0),
    lastAt: typeof v.lastAt === 'number' ? v.lastAt : 0,
    starred: Boolean(v.starred),
    mastered: Boolean(v.mastered)
  }
}

function persist(): void {
  if (!db) return
  db.updatedAt = Date.now()
  writeJson(file(), db)
}

/** 全表词索引：同一个词取等级最低那条，归属主题全部记下 */
function wordIndex(): Map<string, WordMeta> {
  if (index) return index
  const map = new Map<string, WordMeta>()
  const lists = loadExamWords().lists
  for (const list of lists) {
    for (const w of list.words) {
      const key = w.word.toLowerCase()
      const hit = map.get(key)
      if (!hit) {
        map.set(key, {
          word: w.word,
          pos: w.pos,
          def: w.def,
          cefr: w.cefr,
          count: w.count,
          rank: w.rank,
          exam: list.exam,
          exams: [list.name],
          examKeys: [list.exam]
        })
        continue
      }
      if (!hit.examKeys.includes(list.exam)) {
        hit.examKeys.push(list.exam)
        hit.exams.push(list.name)
      }
      if (w.rank < hit.rank) {
        hit.count = w.count
        hit.rank = w.rank
        hit.cefr = w.cefr
        hit.def = w.def
        hit.pos = w.pos
        hit.exam = list.exam
      }
    }
  }
  index = map
  return map
}

/** 词表更新后索引要重建（改了 lexicon.json 或内置表） */
export function invalidateWordIndex(): void {
  index = null
}

function ensureCard(meta: WordMeta): WordCard {
  const key = meta.word.toLowerCase()
  const store = open()
  let card = store.cards[key]
  if (!card) {
    card = {
      word: meta.word,
      stage: 0,
      dueAt: null,
      seen: 0,
      known: 0,
      lapses: 0,
      wrong: 0,
      lastAt: 0,
      starred: false,
      mastered: false
    }
    store.cards[key] = card
  }
  return card
}

function toDrillCard(meta: WordMeta, card: WordCard | null): DrillCard {
  return {
    word: meta.word,
    pos: meta.pos,
    def: meta.def,
    cefr: meta.cefr,
    count: meta.count,
    rank: meta.rank,
    exam: meta.exam,
    exams: meta.exams,
    stage: card?.stage ?? 0,
    dueAt: card?.dueAt ?? null,
    seen: card?.seen ?? 0,
    known: card?.known ?? 0,
    lapses: card?.lapses ?? 0,
    wrong: card?.wrong ?? 0,
    starred: card?.starred ?? false,
    mastered: card?.mastered ?? false,
    isNew: !card || card.seen === 0
  }
}

/** 候选词：exam 传 'all' 或空表示全部主题 */
function candidates(exam: string): WordMeta[] {
  const all = [...wordIndex().values()]
  const key = (exam || 'all').toLowerCase()
  if (key === 'all') return all
  return all.filter((m) => m.examKeys.includes(key))
}

function isDue(card: WordCard, now: number): boolean {
  if (card.mastered) return false
  return card.dueAt !== null && card.dueAt <= now
}

function isTrouble(card: WordCard): boolean {
  return !card.mastered && (card.wrong > 0 || card.lapses > 0)
}

function statsOf(exam: string): DrillStats {
  const list = candidates(exam)
  const store = open()
  const now = Date.now()
  let learned = 0
  let mastered = 0
  let due = 0
  let trouble = 0
  for (const meta of list) {
    const card = store.cards[meta.word.toLowerCase()]
    if (!card || card.seen === 0) continue
    learned++
    if (card.mastered || card.stage >= MAX_STAGE) mastered++
    if (isDue(card, now)) due++
    if (isTrouble(card)) trouble++
  }
  return {
    total: list.length,
    learned,
    mastered,
    due,
    trouble,
    todayReviewed: store.today.reviewed,
    todayKnown: store.today.known
  }
}

export function stats(exam: string): DrillStats {
  return statsOf(exam)
}

/**
 * 取牌。
 *
 * 排序刻意不同：
 * - 新词按词频名次（rank）升序 —— 高频词先学才是正收益
 * - 到期按到期时间升序 —— 拖最久的先补
 * - 错词按「错得多」排 —— 顽固词优先
 */
export function queue(mode: DrillMode, exam: string, limit: number): DrillQueue {
  const store = open()
  const now = Date.now()
  const cap = Math.max(1, Math.min(MAX_LIMIT, Math.floor(limit) || 20))
  const all = candidates(exam)

  const pool: Array<{ meta: WordMeta; card: WordCard | null }> = []
  for (const meta of all) {
    const card = store.cards[meta.word.toLowerCase()] ?? null
    if (mode === 'new') {
      if (card && card.seen > 0) continue
    } else if (mode === 'due') {
      if (!card || !isDue(card, now)) continue
    } else if (mode === 'hard') {
      if (!card || !isTrouble(card)) continue
    } else if (card?.mastered) {
      // 「全部」也跳过已毕业的，否则刷不到新内容
      continue
    }
    pool.push({ meta, card })
  }

  pool.sort((a, b) => {
    if (mode === 'due') {
      return (a.card?.dueAt ?? 0) - (b.card?.dueAt ?? 0)
    }
    if (mode === 'hard') {
      const wa = (a.card?.lapses ?? 0) + (a.card?.wrong ?? 0) * WRONG_WEIGHT
      const wb = (b.card?.lapses ?? 0) + (b.card?.wrong ?? 0) * WRONG_WEIGHT
      if (wa !== wb) return wb - wa
      return (a.card?.lastAt ?? 0) - (b.card?.lastAt ?? 0)
    }
    // new / all：学习名次优先，同名次用语料频次兜底
    if (a.meta.rank !== b.meta.rank) return a.meta.rank - b.meta.rank
    return b.meta.count - a.meta.count
  })

  return {
    cards: pool.slice(0, cap).map((p) => toDrillCard(p.meta, p.card)),
    stats: statsOf(exam),
    remaining: Math.max(0, pool.length - cap)
  }
}

/** 闪卡自评：认识前进一档，模糊退一档，不认识打回起点 */
export function grade(word: string, rating: DrillGrade): WordCard {
  const meta = wordIndex().get(String(word).toLowerCase())
  if (!meta) throw new Error(`词库里没有这个词：${word}`)
  const store = open()
  const now = Date.now()
  const card = ensureCard(meta)

  const stage = nextStage(card.stage, rating)
  card.stage = stage
  card.dueAt = dueAtFor(stage, now)
  card.seen += 1
  card.lastAt = now
  if (rating === 'good') card.known += 1
  if (rating === 'again') card.lapses += 1
  // 走到最后一档算毕业，不再排进复习队列
  if (stage >= MAX_STAGE) card.mastered = true

  store.today.reviewed += 1
  if (rating === 'good') store.today.known += 1
  persist()
  return { ...card }
}

/**
 * 默写判分。
 *
 * 判分在主进程做，不只为防改前端：写错的词要立刻回落到复习队列，
 * 这一步涉及排期计算，放在渲染层就等于把算法抄两遍。
 */
export function spell(word: string, input: string): SpellResult {
  const meta = wordIndex().get(String(word).toLowerCase())
  if (!meta) throw new Error(`词库里没有这个词：${word}`)
  const store = open()
  const now = Date.now()
  const card = ensureCard(meta)

  const verdict = judgeSpelling(meta.word, input)
  const stage = verdict.ok ? nextStage(card.stage, 'good') : 0
  card.stage = stage
  card.dueAt = dueAtFor(stage, now)
  card.seen += 1
  card.lastAt = now
  if (verdict.ok) card.known += 1
  else {
    card.wrong += 1
    card.lapses += 1
    // 写错一次就取消毕业：能认不能写照样不算会
    card.mastered = false
  }
  if (stage >= MAX_STAGE) card.mastered = true

  store.today.spelled += 1
  store.today.reviewed += 1
  if (verdict.ok) store.today.known += 1
  persist()
  return { ok: verdict.ok, near: verdict.near, answer: meta.word, card: { ...card } }
}

export function star(word: string): boolean {
  const meta = wordIndex().get(String(word).toLowerCase())
  if (!meta) throw new Error(`词库里没有这个词：${word}`)
  const card = ensureCard(meta)
  card.starred = !card.starred
  persist()
  return card.starred
}

/** 清空进度；传 word 只清这一个词 */
export function reset(word?: string): void {
  const store = open()
  if (word) {
    delete store.cards[String(word).toLowerCase()]
  } else {
    store.cards = {}
    store.today = blankToday()
  }
  persist()
}

export function exportAll(): WordCard[] {
  return Object.values(open().cards).map((c) => ({ ...c }))
}
