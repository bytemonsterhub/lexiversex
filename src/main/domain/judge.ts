/**
 * 判分。
 *
 * 规则刻意保守：只做「能确定对错」的自动判分，主观题（翻译/简答）标记 manual，
 * 由用户自己对照参考答案，不硬判 —— 机器判作文和翻译只会误伤用户。
 */
import type { GradeDetail, GradeResult, AnswerMap, Pack, Question } from '@shared/types'

/** 归一化：去首尾空白、折叠空格、转小写、去掉常见中英文标点差异 */
export function normalize(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
}

function asArray(value: string | string[] | undefined): string[] {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value.map(String) : [String(value)]
}

export function judge(q: Question, given: string | string[] | undefined): boolean {
  switch (q.kind) {
    case 'single':
    case 'blank':
      return normalize(asArray(given)[0]) === normalize(asArray(q.answer)[0])

    case 'multi': {
      const expected = new Set(asArray(q.answer).map(normalize))
      const got = new Set(asArray(given).map(normalize).filter(Boolean))
      return expected.size === got.size && [...expected].every((x) => got.has(x))
    }

    case 'order': {
      const expected = asArray(q.answer).map(normalize)
      const got = asArray(given).map(normalize)
      return expected.length === got.length && expected.every((x, i) => x === got[i])
    }

    case 'short':
      // 主观题：不自动判分
      return false
  }
}

export function gradePack(pack: Pack, answers: AnswerMap): GradeResult {
  const details: GradeDetail[] = []
  let correct = 0
  let manual = 0

  for (const q of pack.questions) {
    const given = answers[q.id]
    const isManual = q.kind === 'short'
    const ok = isManual ? false : judge(q, given)
    if (ok) correct += 1
    if (isManual) manual += 1
    details.push({
      questionId: q.id,
      correct: ok,
      given,
      expected: q.answer,
      manual: isManual || undefined
    })
  }

  const total = pack.questions.length
  const autoGradable = total - manual
  return {
    attemptId: '',
    correct,
    total,
    accuracy: autoGradable > 0 ? correct / autoGradable : 0,
    details
  }
}
