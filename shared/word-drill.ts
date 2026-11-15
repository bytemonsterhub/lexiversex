/**
 * 词卡间隔重复与默写判分。
 *
 * 放在 shared 里是因为两侧都要用：主进程负责落盘（排下次复习时间），
 * 渲染层负责即时反馈（输入时就能提示「还差一个字母」），
 * 算法只能有一份，否则两边算出来的判分不一致就成了玄学。
 *
 * 刻意不引 SM-2 那种 0~5 打分：背单词的人不会认真区分「4 分还是 5 分」，
 * 三档自评（不认识 / 模糊 / 认识）已经足够，界面上也只需三个键。
 */

import type { DrillGrade } from './types'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

/**
 * 各记忆阶段对应的间隔。
 *
 * 第 0 档 10 分钟是「当天再过一遍」，让新词在遗忘曲线掉下去之前先撞一次；
 * 之后按 1/3/7/16/35/90 天拉开。到最后一档就算长期记忆，不再往下排。
 */
export const STAGE_GAPS = [10 * MIN, 1 * DAY, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY, 90 * DAY] as const

export const MAX_STAGE = STAGE_GAPS.length - 1

/** 自评之后的新阶段。答错直接打回 0 档，模糊退回一档，认识前进一档。 */
export function nextStage(stage: number, grade: DrillGrade): number {
  const cur = clampStage(stage)
  if (grade === 'again') return 0
  if (grade === 'hard') return Math.max(0, cur - 1)
  return Math.min(MAX_STAGE, cur + 1)
}

/** 某档位对应的间隔毫秒数 */
export function gapOf(stage: number): number {
  return STAGE_GAPS[clampStage(stage)] as number
}

/** 下次复习时间戳 */
export function dueAtFor(stage: number, now: number = Date.now()): number {
  return now + gapOf(stage)
}

export function clampStage(stage: number): number {
  if (!Number.isFinite(stage)) return 0
  return Math.min(MAX_STAGE, Math.max(0, Math.floor(stage)))
}

/** CEFR 六档归成四段，界面上的筛选和着色都按这个来 */
export type CefrBand = 'a' | 'b1' | 'b2' | 'c' | 'other'

export function cefrBand(cefr: string): CefrBand {
  if (cefr === 'A1' || cefr === 'A2') return 'a'
  if (cefr === 'B1') return 'b1'
  if (cefr === 'B2') return 'b2'
  if (cefr === 'C1' || cefr === 'C2') return 'c'
  return 'other'
}

/** 界面上展示的「下次复习」文案 */
export function gapLabel(stage: number): string {
  const ms = gapOf(stage)
  if (ms < HOUR) return `${Math.round(ms / MIN)} 分钟后`
  if (ms < DAY) return `${Math.round(ms / HOUR)} 小时后`
  return `${Math.round(ms / DAY)} 天后`
}

/** 归一化：判分时忽略大小写、空格、连字符和首尾标点。
 *
 * 理由是「默写」考的是拼写记忆，不是标点记忆。把 `well-known` 写成
 * `well known` 该算对；但把 `affect` 写成 `effect` 必须算错 —— 那才是真错。
 */
export function normalizeSpelling(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\s\-_'’]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

/** Levenshtein 距离，只用来判断「差一两个字母」这种手滑 */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length

  // 滚动数组：只留上一行，长单词也不会分配太多
  let prev = new Array<number>(b.length + 1)
  let cur = new Array<number>(b.length + 1)
  for (let j = 0; j <= b.length; j++) prev[j] = j

  for (let i = 1; i <= a.length; i++) {
    cur[0] = i
    const ca = a.charCodeAt(i - 1)
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
    }
    const swap = prev
    prev = cur
    cur = swap
  }
  return prev[b.length]
}

export interface SpellVerdict {
  /** 完全正确 */
  ok: boolean
  /** 差一点点（一两个字母），界面上给「再想想」而不是直接判错 */
  near: boolean
  /** 正确的拼写，回填展示用 */
  answer: string
}

/**
 * 默写判分。
 *
 * 空输入不算「接近」，直接错 —— 否则一直按回车就能把卡片刷过去。
 * 长度 3 以内的词没有「接近」区间：cat / cut 差一个字母就是两个词。
 */
export function judgeSpelling(answer: string, input: string): SpellVerdict {
  const want = normalizeSpelling(answer)
  const got = normalizeSpelling(input)
  const base = { answer, ok: false, near: false }
  if (!got) return base
  if (got === want) return { ...base, ok: true }
  const dist = editDistance(want, got)
  const near = want.length >= 4 && dist <= 2 && dist < want.length
  return { ...base, near }
}

/**
 * 逐位比对，用于默写后展示「哪个字母错了」。
 *
 * 以正确答案为基准：界面上要先让人看到正确的词形，再把错的那一位标红，
 * 所以 `ch` 永远是正确答案里的字符，用户实际敲的放进 `want`。
 * 这里不做编辑距离对齐 —— 词都在十几字母以内，按位对齐已经够直观，
 * 真错得离谱时直接看正确答案比看一串插入删除标记更快。
 */
export type CharState = 'hit' | 'miss' | 'absent' | 'extra'
export interface CharDiff {
  ch: string
  state: CharState
  /** `miss` 时是用户在这个位置写的字符 */
  want?: string
}

export function diffChars(answer: string, input: string): CharDiff[] {
  const a = answer.toLowerCase()
  const b = input.toLowerCase()
  const out: CharDiff[] = []

  for (let i = 0; i < a.length; i++) {
    const cb = b[i]
    if (cb === undefined) out.push({ ch: a[i] as string, state: 'absent' })
    else if (cb === a[i]) out.push({ ch: a[i] as string, state: 'hit' })
    else out.push({ ch: a[i] as string, state: 'miss', want: cb })
  }
  // 用户多敲的尾巴单独列出来，让人知道「多写了」
  for (let i = a.length; i < b.length; i++) {
    out.push({ ch: b[i] as string, state: 'extra' })
  }
  return out
}
