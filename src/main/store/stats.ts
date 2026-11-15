/**
 * 学习统计。
 *
 * 全部从 attempts 里的逐题结果聚合，口径只有一处定义：
 * 只统计「已提交」的练习，且主观题不计入正确率分母。
 */
import type {
  DayStat,
  Level,
  Question,
  SkillId,
  SkillStat,
  StationId,
  StationProgress,
  Stats
} from '@shared/types'
import { LEVEL_ORDER, SKILL_LABEL } from '@shared/types'
import { STATION_MAP } from '@shared/stations'
import { loadAll } from '../content/loader'
import { listAttempts } from '../store/user'

function localDay(iso: string): string {
  const d = new Date(iso)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function dayOffset(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return localDay(d.toISOString())
}

export function overview(): Stats {
  const packs = loadAll()

  // questionId -> { skill, level }
  const index = new Map<string, { skill: SkillId; level: Level }>()
  for (const p of packs) {
    for (const q of p.questions) {
      const q2 = q as Question
      index.set(q2.id, {
        skill: q2.skill ?? p.skills[0] ?? 'reading',
        level: p.level
      })
    }
  }

  const attempts = listAttempts().filter((a) => a.finishedAt)

  // 包已经被删掉的历史记录不参与统计：口径要和 stationProgress 一致，
  // 否则「练过 N 套 / 共 M 套」会出现 N > M，技能和等级分布也会被塞进无主的题。
  const known = new Set(packs.map((p) => p.id))

  let answered = 0
  let correct = 0
  const practiced = new Set<string>()
  const bySkill = new Map<SkillId, { answered: number; correct: number }>()
  const byLevel = new Map<Level, { answered: number; correct: number }>()
  const byDay = new Map<string, { answered: number; correct: number }>()

  for (const a of attempts) {
    if (!known.has(a.packId)) continue
    practiced.add(a.packId)
    const results = a.results ?? []
    const day = localDay(a.finishedAt as string)

    for (const r of results) {
      if (r.manual) continue
      const meta = index.get(r.questionId)
      const skill: SkillId = meta?.skill ?? 'reading'
      const level: Level = meta?.level ?? 'B1'

      answered += 1
      if (r.correct) correct += 1

      const s = bySkill.get(skill) ?? { answered: 0, correct: 0 }
      s.answered += 1
      if (r.correct) s.correct += 1
      bySkill.set(skill, s)

      const l = byLevel.get(level) ?? { answered: 0, correct: 0 }
      l.answered += 1
      if (r.correct) l.correct += 1
      byLevel.set(level, l)

      const d = byDay.get(day) ?? { answered: 0, correct: 0 }
      d.answered += 1
      if (r.correct) d.correct += 1
      byDay.set(day, d)
    }
  }

  // 连续练习天数：今天没练但昨天练了，仍算连续，不让用户一觉醒来断掉
  const activeDays = new Set(byDay.keys())
  let streak = 0
  let cursor = activeDays.has(dayOffset(0)) ? 0 : 1
  while (activeDays.has(dayOffset(cursor))) {
    streak += 1
    cursor += 1
  }

  const skills: SkillStat[] = (Object.keys(SKILL_LABEL) as SkillId[]).map((skill) => {
    const s = bySkill.get(skill) ?? { answered: 0, correct: 0 }
    return {
      skill,
      answered: s.answered,
      correct: s.correct,
      accuracy: s.answered ? s.correct / s.answered : 0
    }
  })

  const last14Days: DayStat[] = []
  for (let i = 13; i >= 0; i -= 1) {
    const date = dayOffset(i)
    const d = byDay.get(date) ?? { answered: 0, correct: 0 }
    last14Days.push({ date, answered: d.answered, correct: d.correct })
  }

  return {
    totalAnswered: answered,
    totalCorrect: correct,
    accuracy: answered ? correct / answered : 0,
    practicedPacks: practiced.size,
    totalPacks: packs.length,
    streakDays: streak,
    bySkill: skills,
    byLevel: LEVEL_ORDER.map((level) => {
      const l = byLevel.get(level) ?? { answered: 0, correct: 0 }
      return { level, answered: l.answered, accuracy: l.answered ? l.correct / l.answered : 0 }
    }),
    last14Days
  }
}

/** 供 IPC 层复用的题目定位，避免重复扫描 */
export function questionIndex(): Map<string, { packId: string; q: Question }> {
  const out = new Map<string, { packId: string; q: Question }>()
  for (const p of loadAll()) {
    for (const q of p.questions) out.set(q.id, { packId: p.id, q })
  }
  return out
}

/**
 * 按星港汇总。
 *
 * 大厅右侧面板要显示「某星港有几套题、练了几套、答对多少」，
 * 口径必须和首页总览一致：只统计已提交练习，主观题不进分母。
 */
export function stationProgress(): StationProgress[] {
  const packs = loadAll()
  const stationOfPack = new Map(packs.map((p) => [p.id, p.station]))

  const agg = new Map<StationId, { answered: number; correct: number; practiced: Set<string> }>()
  const ensure = (id: StationId) => {
    let hit = agg.get(id)
    if (!hit) {
      hit = { answered: 0, correct: 0, practiced: new Set<string>() }
      agg.set(id, hit)
    }
    return hit
  }

  for (const at of listAttempts().filter((a) => a.finishedAt)) {
    const station = stationOfPack.get(at.packId)
    if (!station) continue
    const bucket = ensure(station)
    bucket.practiced.add(at.packId)
    for (const r of at.results ?? []) {
      if (r.manual) continue
      bucket.answered += 1
      if (r.correct) bucket.correct += 1
    }
  }

  return (Object.keys(STATION_MAP) as StationId[])
    .filter((id) => STATION_MAP[id].kind === 'pack')
    .map((id) => {
      const mine = packs.filter((p) => p.station === id)
      const bucket = agg.get(id)
      return {
        id,
        packCount: mine.length,
        questionCount: mine.reduce((sum, p) => sum + p.questions.length, 0),
        practicedPacks: bucket?.practiced.size ?? 0,
        answered: bucket?.answered ?? 0,
        accuracy: bucket && bucket.answered ? bucket.correct / bucket.answered : null
      }
    })
}
