/**
 * 内容包结构校验。
 *
 * 宁可跳过单个坏包，也不能让一个格式错误导致整个程序起不来 ——
 * 商业版里用户可能自己往 content 目录塞文件。
 */
import type { Pack, Passage, Question } from '@shared/types'

const KINDS = new Set(['single', 'multi', 'blank', 'order', 'short'])
const LEVELS = new Set(['A1', 'A2', 'B1', 'B2', 'C1'])
const SKILLS = new Set(['vocab', 'grammar', 'listening', 'reading', 'writing', 'translation'])
const BLOCK_KINDS = new Set(['article', 'dialog', 'cloze', 'letters'])
/** 只有「内容包集合」型星港能出现在 Pack.station 上；词网/星轨是功能模块，不承载内容包 */
const PACK_STATIONS = new Set(['cet4', 'cet6', 'postgrad', 'elite', 'mock'])

function isStr(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0
}

function checkQuestion(raw: unknown, index: number): Question | string {
  if (!raw || typeof raw !== 'object') return `questions[${index}] 不是对象`
  const q = raw as Record<string, unknown>

  if (!isStr(q.id)) return `questions[${index}].id 缺失`
  if (!KINDS.has(String(q.kind))) return `questions[${index}].kind 非法`
  if (!isStr(q.stem)) return `questions[${index}].stem 缺失`
  if (q.answer === undefined || q.answer === null) return `questions[${index}].answer 缺失`

  if (q.kind === 'single' || q.kind === 'multi') {
    const options = q.options
    if (!Array.isArray(options) || options.length < 2) {
      return `questions[${index}] 选择题至少要有 2 个选项`
    }
    for (const [i, opt] of options.entries()) {
      if (!opt || typeof opt !== 'object') return `questions[${index}].options[${i}] 非法`
      const o = opt as Record<string, unknown>
      if (!isStr(o.key) || !isStr(o.text)) return `questions[${index}].options[${i}] 缺 key/text`
    }
    const keys = options.map((o) => String((o as Record<string, unknown>).key))
    if (q.kind === 'single') {
      if (typeof q.answer !== 'string' || !keys.includes(q.answer)) {
        return `questions[${index}] 单选答案不在选项里`
      }
    } else {
      if (!Array.isArray(q.answer) || q.answer.some((a) => !keys.includes(String(a)))) {
        return `questions[${index}] 多选答案不在选项里`
      }
    }
  }

  return {
    id: q.id,
    kind: q.kind as Question['kind'],
    stem: q.stem,
    options: q.options as Question['options'],
    answer: q.answer as Question['answer'],
    explain: isStr(q.explain) ? q.explain : undefined,
    difficulty: typeof q.difficulty === 'number' ? Math.min(5, Math.max(1, q.difficulty)) : 3,
    skill: SKILLS.has(String(q.skill)) ? (q.skill as Question['skill']) : undefined,
    tags: Array.isArray(q.tags) ? q.tags.map(String) : undefined
  }
}

function checkPassage(
  raw: unknown,
  index: number,
  questionIds: Set<string>
): Passage | string {
  if (!raw || typeof raw !== 'object') return `passages[${index}] 不是对象`
  const p = raw as Record<string, unknown>
  if (!isStr(p.id)) return `passages[${index}].id 缺失`
  if (!BLOCK_KINDS.has(String(p.kind))) return `passages[${index}].kind 非法`
  if (!Array.isArray(p.blocks) || p.blocks.length === 0) {
    return `passages[${index}].blocks 为空`
  }

  const blocks: Passage['blocks'] = []
  for (const [i, b] of p.blocks.entries()) {
    if (!b || typeof b !== 'object') return `passages[${index}].blocks[${i}] 非法`
    const block = b as Record<string, unknown>
    if (!isStr(block.text)) return `passages[${index}].blocks[${i}].text 缺失`
    blocks.push({
      label: isStr(block.label) ? block.label : undefined,
      text: block.text,
      speaker: isStr(block.speaker) ? block.speaker : undefined
    })
  }

  const ids = Array.isArray(p.questionIds) ? p.questionIds.map(String) : []
  for (const id of ids) {
    if (!questionIds.has(id)) return `passages[${index}] 引用了不存在的题目 ${id}`
  }

  return {
    id: p.id,
    kind: p.kind as Passage['kind'],
    title: isStr(p.title) ? p.title : undefined,
    blocks,
    translation: Array.isArray(p.translation) ? p.translation.map(String) : undefined,
    // 只接受纯文件名：路径穿越、远程 URL 一律丢弃，音频只从内置目录取
    audio: isStr(p.audio) && /^[a-z0-9][a-z0-9-]*\.(mp3|ogg)$/i.test(p.audio) ? p.audio : undefined,
    questionIds: ids
  }
}

export function validatePack(raw: unknown): { pack: Pack } | { error: string } {
  if (!raw || typeof raw !== 'object') return { error: '内容包不是 JSON 对象' }
  const d = raw as Record<string, unknown>

  if (!isStr(d.id)) return { error: 'id 缺失' }
  if (!isStr(d.title)) return { error: 'title 缺失' }
  if (!LEVELS.has(String(d.level))) return { error: `level 非法: ${String(d.level)}` }
  if (!Array.isArray(d.questions) || d.questions.length === 0) return { error: 'questions 为空' }

  const skills = Array.isArray(d.skills) ? d.skills.map(String) : []
  const badSkill = skills.find((s) => !SKILLS.has(s))
  if (badSkill) return { error: `skills 含非法值: ${badSkill}` }

  // 缺少 station 时落到 cet4：用户自己塞进来的第三方内容包不该因为没写星港就被丢弃
  const station = PACK_STATIONS.has(String(d.station)) ? (d.station as Pack['station']) : 'cet4'

  const questions: Question[] = []
  for (const [i, q] of d.questions.entries()) {
    const got = checkQuestion(q, i)
    if (typeof got === 'string') return { error: got }
    questions.push(got)
  }

  const questionIds = new Set(questions.map((q) => q.id))
  const passages: Passage[] = []
  const rawPassages = Array.isArray(d.passages) ? d.passages : []
  for (const [i, p] of rawPassages.entries()) {
    const got = checkPassage(p, i, questionIds)
    if (typeof got === 'string') return { error: got }
    passages.push(got)
  }

  return {
    pack: {
      id: d.id,
      title: d.title,
      subtitle: isStr(d.subtitle) ? d.subtitle : undefined,
      level: d.level as Pack['level'],
      topic: isStr(d.topic) ? d.topic : '综合',
      skills: skills as Pack['skills'],
      station,
      series: isStr(d.series) ? d.series : undefined,
      estimatedMinutes:
        typeof d.estimatedMinutes === 'number' ? Math.max(1, Math.round(d.estimatedMinutes)) : 10,
      passages,
      questions,
      meta: {
        author: isStr((d.meta as Record<string, unknown>)?.author)
          ? String((d.meta as Record<string, unknown>).author)
          : '语穹原创',
        license: isStr((d.meta as Record<string, unknown>)?.license)
          ? String((d.meta as Record<string, unknown>).license)
          : '原创内容',
        version: isStr((d.meta as Record<string, unknown>)?.version)
          ? String((d.meta as Record<string, unknown>).version)
          : '1.0',
        createdAt: isStr((d.meta as Record<string, unknown>)?.createdAt)
          ? String((d.meta as Record<string, unknown>).createdAt)
          : new Date().toISOString(),
        provenance: isStr((d.meta as Record<string, unknown>)?.provenance)
          ? String((d.meta as Record<string, unknown>).provenance)
          : ''
      }
    }
  }
}
