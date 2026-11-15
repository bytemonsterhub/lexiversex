/**
 * 真题文本解析器。
 *
 * 商业版不内置任何受版权保护的真题 —— 真题由用户自己录入自用。
 * 这里负责把「从 PDF / Word 里复制出来的真题文字」拆成结构化的材料 + 题目 + 答案。
 *
 * 设计原则：**宁可少认，不可错认**。
 * 真题排版千差万别，与其猜测，不如用几条强约束把误判挡掉：
 *   1. 题号必须单调递增（挡掉正文里的 "1.5 million"、"1990. " 之类）
 *   2. 选项字母必须从 A 起连续/递增（挡掉正文里的 "Dr. A."）
 *   3. 选项行文本不能过长（挡掉整段正文被误当选项）
 * 解析不出来的部分会进 warnings，用户在预览里自己改。
 *
 * 纯函数，无 Node 依赖 —— 渲染进程直接 import 做实时预览。
 */
import type { Level, Pack, Passage, Question, SkillId, StationId } from './types'

// ---- 中间结构（预览页直接消费） ---------------------------------------------

export interface ParsedOption {
  key: string
  text: string
}

export interface ParsedQuestion {
  /** 原文里的题号，用于对照答案区 */
  number: number
  stem: string
  options: ParsedOption[]
  /** 解析到的答案；null 表示原文没找到 */
  answer: string | null
  /** 用户在预览里手动改过答案 */
  edited?: boolean
}

export interface ParsedSection {
  /** 材料标题，如 "Passage One"；没有则 null */
  title: string | null
  lines: string[]
  questions: ParsedQuestion[]
}

export interface ParseStats {
  sections: number
  questions: number
  answered: number
  withOptions: number
}

export interface ParseResult {
  /** 试卷标题（如 "2024年6月大学英语四级考试真题（第一套）"） */
  title: string | null
  sections: ParsedSection[]
  /** 没有配套材料的独立题（如余下的语法/词汇题） */
  standalone: ParsedQuestion[]
  warnings: string[]
  stats: ParseStats
}

// ---- 正则 -------------------------------------------------------------------

/** 纯页码行：`12` / `- 12 -` / `— 12` */
const PAGE_NOISE = /^[\s\-—–]*\d{1,3}[\s\-—–]*$/
/** 页眉页脚：`第 3 页` / `大学英语四级考试真题 第 3 页` */
const PAGE_HEADER = /第\s*\d{1,3}\s*页|共\s*\d{1,3}\s*页|Page\s*\d{1,3}\s*(?:of\s*\d+)?\s*$/i
/** 试卷抬头：`2024年6月大学英语四级考试真题` */
const EXAM_HEAD = /^\d{4}\s*年\s*\d{1,2}\s*月.*(真题|考试|试卷|模拟)/
/** 答案区起点 */
const ANSWER_HEAD =
  /^(?:参\s*考\s*答\s*案|答\s*案(?:与|及)?(?:解析|详解)?|答案部分|答案速查|Answer\s*Keys?|Keys?)\s*[:：]?\s*$/i
/** 材料 / 分区标题 */
const SECTION_HEAD =
  /^(?:Passage\s+(?:One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|\d{1,2})|Conversation\s+(?:One|Two|Three|Four|\d{1,2})|News\s+Report\s*(?:One|Two|Three|\d{1,2})?|Lecture\s+\d{1,2}|Talk\s+\d{1,2}|Recording\s+\d{1,2}|Text\s+(?:[A-D]|\d{1,2})|Section\s+[A-C](?=$|\s)|Part\s+[IVX]{1,4}(?=$|\s)|Directions\s*[:：])/i

/**
 * 「Questions 16 to 18 are based on ...」这类说明句。
 * 它既不是材料标题也不是正文 —— 不能覆盖掉刚才拿到的 "Passage One"，否则材料全变成这句话。
 */
const QUESTIONS_HINT = /^Questions?\s+\d{1,3}\s*(?:to|[–—~-])\s*\d{1,3}\b/i

/** 题号：`1.` `1、` `1)` `（1）` `[1]` */
const Q_HEAD = /^(?:第\s*)?(\d{1,3})\s*[.．、\)）]\s*(?!\d)(.*)$/
const Q_HEAD_PAREN = /^[（(]\s*(\d{1,3})\s*[)）]\s*(?!\d)(.*)$/
const Q_HEAD_BRACKET = /^\[(\d{1,3})\]\s*(.*)$/
/** 行首的 Section / Part 标记（用于区分子卷，不参与材料正文） */
const HARD_BREAK = /^(?:Section\s+[A-C](?=$|\s)|Part\s+(?:[IVX]{1,4}|[A-D])(?=$|\s))/i

/** 行尾内联答案：`【答案】A` / `答案：B` */
const INLINE_ANSWER = /[【\[]\s*答\s*案\s*[】\]]\s*[:：]?\s*([A-O])|答\s*案\s*[:：]\s*([A-O])(?![A-Za-z])/i

/**
 * 从网页或 PDF 复制时混进来的非正文行。
 *
 * 这类行如果留着，会原样出现在阅读区里，比识别失败更烦人：
 * 用户看到的是一篇「本文选自……点击查看答案解析……」的怪文章。
 */
const COPY_NOISE = new RegExp(
  '^(?:' +
    [
      '本文选自',
      '文章来源',
      '文章出处',
      '来源\\s*[:：]',
      '原文链接',
      '阅读原文',
      '点击查看',
      '点击下载',
      '查看答案',
      '查看解析',
      '答案解析',
      '试题解析',
      '上一题',
      '下一题',
      '上一篇',
      '下一篇',
      '返回顶部',
      '返回列表',
      '相关推荐',
      '猜你喜欢',
      '热点推荐',
      '广告',
      '收藏本站',
      '登录后',
      '\\[?解析\\]?\\s*[:：]',
      '\\[?考点\\]?\\s*[:：]',
      '参考译文',
      '译文\\s*[:：]',
      '全文翻译',
      '难度\\s*[:：]',
      '正确率',
      'content\\s*truncated',
      '\\d{1,4}\\s*/\\s*\\d{1,4}\\s*$'
    ].join('|') +
    ')',
  'i'
)

/**
 * 把被硬换行打断的段落接回去。
 *
 * 网页和 PDF 复制出来常见两种形态：
 *  1. 段落之间有空行 → 按空行切段，段内整行拼接（最可靠）
 *  2. 完全没有空行 → 只能靠「上一行没有句末标点 + 本行小写开头」猜
 * 不合并的话，一篇 350 词的文章会变成二三十个一行的短段，阅读区完全没法看。
 */
/**
 * 是不是「复制时带进来的非正文」。
 *
 * 除了固定的关键词表，还要挡掉面包屑导航（`首页 > 四级 > 2024年6月`）——
 * 站点结构各不相同，没法穷举，只能按形态判断。
 */
function isCopyNoise(line: string): boolean {
  if (COPY_NOISE.test(line)) return true
  const separators = line.match(/\s*[›»]\s*|\s>\s/g)
  if (
    separators !== null &&
    separators.length >= 1 &&
    line.length <= 70 &&
    !/[.。!?？]/.test(line)
  ) {
    return true
  }
  return false
}

function mergeBrokenLines(lines: string[]): string[] {
  // 段落标号开头（[A] / [B]）本身就是段落边界，绝不能被并进上一段
  const isLabelStart = (s: string): boolean => /^\[[A-O]\]\s/.test(s)
  const hasBlank = lines.some((l) => l.trim() === '')

  if (hasBlank) {
    const out: string[] = []
    let cur: string[] = []
    const flush = (): void => {
      if (cur.length > 0) out.push(cur.join(' ').replace(/\s{2,}/g, ' ').trim())
      cur = []
    }
    for (const l of lines) {
      if (l.trim() === '') {
        flush()
        continue
      }
      if (isLabelStart(l.trim()) && cur.length > 0) flush()
      cur.push(l.trim())
    }
    flush()
    return out.filter(Boolean)
  }

  const out: string[] = []
  for (const l of lines) {
    const line = l.trim()
    if (!line) continue
    const prev = out[out.length - 1]
    if (
      prev !== undefined &&
      !isLabelStart(line) &&
      !/[.?!:;"”’)\]]$/.test(prev) &&
      /^[a-z(“"'’]/.test(line)
    ) {
      out[out.length - 1] = `${prev} ${line}`
    } else {
      out.push(line)
    }
  }
  return out
}

/** 答案区：`1-5 ABCDA` / `1—5：ABCDA` / `1-5 A B C D A` */
const KEY_RANGE = /(\d{1,3})\s*(?:[-–—~至]\s*(\d{1,3}))\s*[:：]?\s*([A-O](?:[\s,，]{0,2}[A-O]){1,})/gi
/**
 * 整行只有一个区间答案，没有任何抬头。
 *
 * 网页复制时「参考答案」这四个字经常被当成导航/广告过滤掉，剩下一行孤零零的
 * `1-5 ABCDA`。要求**整行锚定**才认：正文里出现「1-3 ABC」这种连续词组的概率极低，
 * 加了 ^$ 之后就不会把材料文字错当答案。
 */
const BARE_KEY_LINE =
  /^\s*\d{1,3}\s*[-–—~至]\s*\d{1,3}\s*[:：]?\s*[A-O](?:[\s,，]{0,2}[A-O])+\s*$/
/** 答案区：`1. A` / `1 A` / `1、A` */
const KEY_SINGLE = /(\d{1,3})\s*[.．、\)）:：]?\s*([A-O])(?![A-Za-z])/gi

const LETTERS = 'ABCDEFGHIJKLMNO'

function keyIndex(letter: string): number {
  return LETTERS.indexOf(letter.toUpperCase())
}

/** 找出形如 `A.` `A)` `A、` 的标记位置；要求前面是行首或空白 */
function findMarkers(line: string): { key: string; start: number; end: number }[] {
  const out: { key: string; start: number; end: number }[] = []
  const re = /([A-O])\s*[.．、\)）]\s*/g
  let m: RegExpExecArray | null
  while ((m = re.exec(line)) !== null) {
    const start = m.index
    if (start > 0 && !/[\s\u3000]/.test(line[start - 1] as string)) continue
    const key = (m[1] as string).toUpperCase()
    out.push({ key, start, end: re.lastIndex })
  }
  return out
}

/**
 * 把一行拆成若干选项。
 *
 * @param existing 当前题目已经收集到的选项字母。
 *   正常情况下下一个必须是 A 之后的连续字母；但选词填空的 15 个词常排成两列
 *   （`A) access  I) ordinary` / `B) constantly  J) potential`），行首字母不连续。
 *   这时允许「字母没出现过 + 行短」的行作为选项，避免词库被当成正文吞掉。
 */
function splitOptionLine(line: string, existing: string[]): ParsedOption[] | null {
  const markers = findMarkers(line)
  if (markers.length === 0) return null

  const first = markers[0] as { key: string; start: number; end: number }
  const want = existing.length > 0 ? LETTERS[existing.length] ?? null : 'A'
  const loose =
    existing.length > 0 &&
    !existing.includes(first.key) &&
    (markers.length >= 2 || line.length <= 80)
  if (first.key !== want && !loose) return null

  // 后续标记必须严格递增（允许跳号：两列词库 A|I 就是这种情况）
  let prev = keyIndex(first.key)
  for (let i = 1; i < markers.length; i += 1) {
    const cur = keyIndex((markers[i] as { key: string }).key)
    if (cur <= prev) return null
    prev = cur
  }

  const out: ParsedOption[] = []
  for (let i = 0; i < markers.length; i += 1) {
    const cur = markers[i] as { key: string; start: number; end: number }
    const next = markers[i + 1] as { key: string; start: number } | undefined
    const text = line.slice(cur.end, next ? next.start : undefined).trim()
    out.push({ key: cur.key, text })
  }

  // 单个标记且文本很长 → 更可能是正文里恰好出现的 "A."，不是选项
  if (out.length === 1 && (out[0] as ParsedOption).text.length > 160) return null

  return out
}

/** 提取行内答案并返回去掉答案片段后的行 */
function stripInlineAnswer(line: string): { line: string; answer: string | null } {
  const m = INLINE_ANSWER.exec(line)
  if (!m) return { line, answer: null }
  const letter = (m[1] ?? m[2] ?? '').toUpperCase()
  return { line: line.replace(m[0], ' ').replace(/\s{2,}/g, ' ').trim(), answer: letter || null }
}

function matchQuestionHead(line: string): { number: number; rest: string } | null {
  for (const re of [Q_HEAD, Q_HEAD_PAREN, Q_HEAD_BRACKET]) {
    const m = re.exec(line)
    if (!m) continue
    const n = Number(m[1])
    if (!Number.isFinite(n) || n <= 0 || n > 200) continue
    return { number: n, rest: (m[2] ?? '').trim() }
  }
  return null
}

// ---- 答案区 -----------------------------------------------------------------

/** 解析答案区文本为「题号 → 字母」映射 */
function parseAnswerBlock(lines: string[]): Map<number, string> {
  const out = new Map<number, string>()
  const text = lines.join('\n')

  // 先处理 `1-5 ABCDA` 这种区间，占位后再扫单条，避免顺序错乱
  const consumed: [number, number][] = []
  for (const m of text.matchAll(KEY_RANGE)) {
    const from = Number(m[1])
    const to = Number(m[2] ?? m[1])
    const letters = (m[3] ?? '').toUpperCase().replace(/[\s,，]/g, '')
    if (!Number.isFinite(from) || !Number.isFinite(to)) continue
    if (to < from || to - from > 60) continue
    const idx = m.index ?? 0
    consumed.push([idx, idx + m[0].length])
    for (let i = 0; i < letters.length && from + i <= to; i += 1) {
      out.set(from + i, letters[i] as string)
    }
  }

  for (const m of text.matchAll(KEY_SINGLE)) {
    const idx = m.index ?? 0
    if (consumed.some(([a, b]) => idx >= a && idx < b)) continue
    const n = Number(m[1])
    const letter = (m[2] ?? '').toUpperCase()
    if (!Number.isFinite(n) || !letter) continue
    if (!out.has(n)) out.set(n, letter)
  }

  return out
}

// ---- 主流程 -----------------------------------------------------------------

export function parseExamText(raw: string): ParseResult {
  const warnings: string[] = []

  const lines = raw
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0|\u2007|\u202f/g, ' ')
    .replace(/\u200b/g, '')
    .split('\n')
    .map((l) => l.replace(/[\s\u3000]+$/, ''))

  const sections: ParsedSection[] = []
  let title: string | null = null
  let curSection: ParsedSection | null = null
  let curQ: ParsedQuestion | null = null
  let lastNumber = 0
  /** 进入答案区后，收集剩余行 */
  const answerLines: string[] = []
  let inAnswerBlock = false
  /** 已识别出的题目，用于把「1. B」这类单独成行的答案认回来 */
  const byNumber = new Map<number, ParsedQuestion>()

  function ensureSection(): ParsedSection {
    if (!curSection) {
      curSection = { title: null, lines: [], questions: [] }
      sections.push(curSection)
    }
    return curSection
  }

  function flushQuestion(): void {
    if (!curQ) return
    const q = curQ
    curQ = null
    if (q.stem.length === 0 && q.options.length === 0) return
    // 题干与选项都空但只有题号的，直接丢
    byNumber.set(q.number, q)
    ensureSection().questions.push(q)
  }

  for (const original of lines) {
    const trimmed = original.trim()

    if (trimmed.length === 0) {
      // 空行是段落边界，留给 mergeBrokenLines 切段；题目内部的空行直接忽略
      if (
        !curQ &&
        curSection &&
        curSection.lines.length > 0 &&
        curSection.lines[curSection.lines.length - 1] !== ''
      ) {
        curSection.lines.push('')
      }
      continue
    }

    if (inAnswerBlock) {
      answerLines.push(trimmed)
      continue
    }

    if (PAGE_NOISE.test(trimmed) || PAGE_HEADER.test(trimmed)) continue

    // 答案区起点：不论当前是否还有没写完的题，都要先把题收尾再切模式
    if (ANSWER_HEAD.test(trimmed)) {
      flushQuestion()
      inAnswerBlock = true
      continue
    }

    // 没有抬头的区间答案行：只收这一行，不切答案模式 ——
    // 有的卷子每篇材料后面跟一行 `1-5 ABCDA`，后面还有正文，切模式会把正文吞掉
    if (BARE_KEY_LINE.test(trimmed)) {
      flushQuestion()
      answerLines.push(trimmed)
      continue
    }

    // 试卷抬头：第一条当标题，重复出现的直接丢
    if (EXAM_HEAD.test(trimmed)) {
      flushQuestion()
      if (!title) title = trimmed
      continue
    }

    // 硬分区（Section A / Part I）：换卷面结构，不并入材料正文。
    // title 置空 —— 紧跟着出现的 Passage / News Report 之类才是真正的材料标题。
    if (HARD_BREAK.test(trimmed)) {
      flushQuestion()
      // 换分区后题号会重新起算（听力到阅读可能从 3 直接跳到 16），重置游标
      lastNumber = 0
      curSection = { title: null, lines: [], questions: [] }
      sections.push(curSection)
      continue
    }

    // 「Questions 16 to 18 are based on ...」说明句：丢掉，别让它覆盖材料标题
    if (QUESTIONS_HINT.test(trimmed)) {
      flushQuestion()
      continue
    }

    // 材料标题
    if (SECTION_HEAD.test(trimmed)) {
      flushQuestion()
      lastNumber = 0
      // 当前材料还没有正文 → 只是连续几个标题，合并成同一个材料的标题
      if (curSection && curSection.lines.length === 0 && curSection.questions.length === 0) {
        curSection.title = trimmed
      } else {
        curSection = { title: trimmed, lines: [], questions: [] }
        sections.push(curSection)
      }
      continue
    }

    const inline = stripInlineAnswer(trimmed)
    const line = inline.line

    // 复制带进来的噪音（「答案解析：…」「本文选自…」、面包屑导航）。
    // 必须在题号/选项之前拦：否则「答案解析：…」会被当成题干续行粘到上一道题上。
    if (line && isCopyNoise(line)) {
      if (inline.answer && curQ && !curQ.answer) curQ.answer = inline.answer
      continue
    }

    // 题号行
    const head = matchQuestionHead(line)

    // 「1. B」：当前正在写的这道题，编号 + 单个答案字母（网页版真题常见）
    if (curQ) {
      const bare = /^(\d{1,3})\s*[.．、\)）:：]?\s*([A-O])$/i.exec(line)
      if (bare && Number(bare[1]) === curQ.number) {
        if (!curQ.answer) curQ.answer = (bare[2] ?? '').toUpperCase()
        continue
      }
    }

    if (head) {
      // 「1. B」这类单独成行的答案：题号 + 单个字母，且该号已经出过题
      const existing = byNumber.get(head.number)
      if (/^[A-O]$/i.test(head.rest) && existing) {
        if (!existing.answer) existing.answer = head.rest.toUpperCase()
        continue
      }
    }
    if (head && (lastNumber === 0 || (head.number > lastNumber && head.number <= lastNumber + 6))) {
      flushQuestion()
      lastNumber = head.number
      curQ = { number: head.number, stem: '', options: [], answer: inline.answer }
      // 题干和选项可能挤在同一行（从 PDF 复制几乎必然如此）
      const inlineOpts = head.rest ? splitOptionLine(head.rest, []) : null
      if (inlineOpts) {
        const markers = findMarkers(head.rest)
        const firstStart = markers.length > 0 ? (markers[0] as { start: number }).start : 0
        curQ.stem = head.rest.slice(0, firstStart).trim()
        curQ.options.push(...inlineOpts)
      } else if (head.rest) {
        curQ.stem = head.rest
      }
      continue
    }

    // 单独一行的「答案：A」——归给当前题；行内没有别的正文就直接收工
    if (inline.answer && curQ) {
      if (!curQ.answer) curQ.answer = inline.answer
      if (!line) continue
    }

    // 选项行
    if (curQ) {
      const q = curQ
      // 已有选项时，只有「下一个该出现的字母」才认；否则当作正文
      const opts = splitOptionLine(line, q.options.map((o) => o.key))
      if (opts) {
        q.options.push(...opts)
        continue
      }
    }

    // 正文行
    if (curQ) {
      const q = curQ
      if (q.options.length > 0) {
        // PDF 断行：续到最后一条选项
        const last = q.options[q.options.length - 1] as ParsedOption
        last.text = `${last.text} ${line}`.replace(/\s{2,}/g, ' ').trim()
      } else {
        q.stem = q.stem ? `${q.stem} ${line}`.replace(/\s{2,}/g, ' ').trim() : line
      }
      continue
    }

    if (isCopyNoise(line)) continue
    ensureSection().lines.push(line)
  }

  flushQuestion()

  // ---- 答案回填 ----
  const key = parseAnswerBlock(answerLines)
  const all: ParsedQuestion[] = []
  for (const s of sections) all.push(...s.questions)
  for (const q of all) {
    if (q.answer) continue
    const hit = key.get(q.number)
    if (hit) q.answer = hit
  }

  // ---- 收尾整理 ----
  // 1. 去掉完全没有内容的材料
  const kept = sections.filter((s) => s.lines.length > 0 || s.questions.length > 0)
  // 2. 没有正文但挂着题目的材料 → 这些题其实是独立题
  const standalone: ParsedQuestion[] = []
  const withBody: ParsedSection[] = []
  for (const s of kept) {
    if (s.lines.length === 0) standalone.push(...s.questions)
    else withBody.push(s)
  }

  // 3. 材料正文里残留的分区标题行清掉，再把硬换行接回自然段
  for (const s of withBody) {
    s.lines = s.lines.filter(
      (l) => !SECTION_HEAD.test(l) && !HARD_BREAK.test(l) && !EXAM_HEAD.test(l)
    )
    s.lines = mergeBrokenLines(s.lines)
  }

  // 4. 只剩「说明文字」没有题目的材料是考试指令（Directions），不是训练材料 —— 丢弃。
  //    正文被清空的，题目转独立题，免得连带把题弄丢。
  const nonEmpty: ParsedSection[] = []
  for (const s of withBody) {
    if (s.lines.length === 0) {
      standalone.push(...s.questions)
      continue
    }
    if (s.questions.length === 0) continue
    nonEmpty.push(s)
  }
  const droppedSections = withBody.filter((s) => s.lines.length > 0 && s.questions.length === 0).length

  const questions = [...nonEmpty.flatMap((s) => s.questions), ...standalone]

  // ---- 警告 ----
  const noAnswer = questions.filter((q) => !q.answer)
  if (noAnswer.length > 0) {
    warnings.push(
      `有 ${noAnswer.length} 道题没找到答案（题号 ${noAnswer
        .slice(0, 8)
        .map((q) => q.number)
        .join('、')}${noAnswer.length > 8 ? ' 等' : ''}），需要手动补或按主观题保存`
    )
  }
  const noOptions = questions.filter((q) => q.options.length === 0)
  if (noOptions.length > 0) {
    warnings.push(
      `有 ${noOptions.length} 道题没识别出选项（题号 ${noOptions
        .slice(0, 8)
        .map((q) => q.number)
        .join('、')}${noOptions.length > 8 ? ' 等' : ''}），将按填空题保存`
    )
  }
  // 题号连续性
  const numbers = questions.map((q) => q.number).sort((a, b) => a - b)
  const gaps: string[] = []
  for (let i = 1; i < numbers.length; i += 1) {
    const diff = (numbers[i] as number) - (numbers[i - 1] as number)
    if (diff > 1) gaps.push(`${numbers[i - 1]}→${numbers[i]}`)
  }
  if (gaps.length > 0) {
    warnings.push(`题号不连续：${gaps.slice(0, 6).join('，')}${gaps.length > 6 ? ' 等' : ''}，可能有题没识别到`)
  }
  if (questions.length === 0) {
    warnings.push('没有识别到任何题目。请检查文本里是否有「1.」「2.」形式的题号，或改用示例格式')
  }
  if (droppedSections > 0) {
    warnings.push(`有 ${droppedSections} 段材料下没有识别到题目（多为 Directions 说明段），已忽略`)
  }

  // 选词填空（banked cloze）：词库是十几行 A–O 单词，空格位置只存在于原文排版里，
  // 纯文本无法还原哪一句挖了哪个空 —— 与其瞎猜，不如明确告诉用户这一段要手工整理。
  // 注意两点：要扫 withBody（词库所在段常因「没有题目」已被丢弃）；
  // 且此时段落已经过 mergeBrokenLines 合并，所以按「不同字母数」判断，不按行数。
  const bankText = withBody.flatMap((s) => s.lines).join('\n')
  const bankKeys = new Set(
    [...bankText.matchAll(/(?:^|\s)([A-O])\s*[.．、\)）]\s*[A-Za-z][A-Za-z\-']{1,18}(?=\s|$)/g)].map((m) =>
      (m[1] as string).toUpperCase()
    )
  )
  if (bankKeys.size >= 8) {
    warnings.push(
      `检测到疑似「选词填空」词库（${bankKeys.size} 个字母的单词表）。这类题的挖空位置只存在于原卷排版中，` +
        `无法从文本自动还原，建议这一段单独手工录入，或先只导入其余题型`
    )
  }

  return {
    title,
    sections: nonEmpty,
    standalone,
    warnings,
    stats: {
      sections: nonEmpty.length,
      questions: questions.length,
      answered: questions.filter((q) => q.answer).length,
      withOptions: questions.filter((q) => q.options.length >= 2).length
    }
  }
}

// ---- 转成内容包 -------------------------------------------------------------

export interface ImportOptions {
  /** 试卷名，必填 */
  title: string
  subtitle?: string
  station: StationId
  level: Level
  estimatedMinutes: number
  skills: SkillId[]
  /** 缺答案的题是否剔除（true）还是存为主观题（false） */
  dropUnanswered: boolean
  /**
   * 指定内容包 id。
   * 批量导入时同一毫秒内会连续建多个包，时间戳 id 会撞，必须由调用方给唯一值。
   */
  packId?: string
}

/** 对话材料识别：连续两行以上以「名字:」开头 */
function looksLikeDialog(lines: string[]): boolean {
  let hits = 0
  for (const l of lines) {
    if (/^[A-Z][A-Za-z'’\-]{1,20}\s*[:：]\s+\S/.test(l)) hits += 1
  }
  return hits >= 2
}

function slugId(): string {
  return `imp-${Date.now().toString(36)}`
}

export function buildPack(result: ParseResult, opts: ImportOptions): { pack: Pack; warnings: string[] } {
  const warnings: string[] = []
  const packId = opts.packId ?? slugId()
  const passages: Passage[] = []
  const questions: Question[] = []
  let skipped = 0

  const groups: { title: string | null; lines: string[]; qs: ParsedQuestion[] }[] = [
    ...result.sections.map((s) => ({ title: s.title, lines: s.lines, qs: s.questions })),
    ...(result.standalone.length > 0
      ? [{ title: null, lines: ['（以下为独立题，无配套材料）'], qs: result.standalone }]
      : [])
  ]

  for (const [gi, group] of groups.entries()) {
    const passageId = `p${gi + 1}`
    const questionIds: string[] = []

    for (const pq of group.qs) {
      if (opts.dropUnanswered && !pq.answer) {
        skipped += 1
        continue
      }
      const id = `${packId}-q${pq.number}`
      const hasOptions = pq.options.length >= 2
      const kind: Question['kind'] = pq.answer
        ? hasOptions
          ? 'single'
          : 'blank'
        : 'short'
      questions.push({
        id,
        kind,
        stem: pq.stem || `第 ${pq.number} 题`,
        // 词库是两列排版的，收集顺序是 A、I、B、J…，存盘前按字母还原成 A、B、C…
        options: hasOptions
          ? [...pq.options].sort((a, b) => keyIndex(a.key) - keyIndex(b.key))
          : undefined,
        // 无答案时留空：short 类型不参与自动判分
        answer: pq.answer ?? '',
        difficulty: 3,
        skill: opts.skills[0] ?? 'reading'
      })
      questionIds.push(id)
    }

    if (questionIds.length === 0) continue

    passages.push({
      id: passageId,
      kind: looksLikeDialog(group.lines) ? 'dialog' : 'article',
      title: group.title ?? undefined,
      blocks: group.lines.map((text) => {
        const m = /^([A-Z][A-Za-z'’\-]{1,20})\s*[:：]\s+([\s\S]+)$/.exec(text)
        if (m && looksLikeDialog(group.lines)) {
          return { speaker: m[1] as string, text: m[2] as string }
        }
        return { text }
      }),
      questionIds
    })
  }

  if (skipped > 0) warnings.push(`已跳过 ${skipped} 道缺答案的题`)

  const pack: Pack = {
    id: packId,
    title: opts.title,
    subtitle: opts.subtitle,
    level: opts.level,
    topic: '试卷',
    skills: opts.skills.length > 0 ? opts.skills : ['reading'],
    station: opts.station,
    series: opts.subtitle,
    estimatedMinutes: opts.estimatedMinutes,
    passages,
    questions,
    meta: {
      author: '用户导入',
      license: '用户自用',
      version: '1.0',
      createdAt: new Date().toISOString(),
      provenance: `由用户自行录入的试卷文本解析生成（原始长度 ${result.stats.sections} 段材料 / ${result.stats.questions} 题）。软件不随包分发任何第三方试题内容。`
    }
  }

  return { pack, warnings }
}

/**
 * 剥掉 Vue 的响应式包装。
 *
 * 渲染进程里 result 是 ref/reactive，题目与选项都是 Proxy；而 IPC 走结构化克隆，
 * Proxy 直接丢出 "An object could not be cloned"。这里绕一圈 JSON 还原成纯对象。
 * pack 本身是纯数据（无函数、无循环引用），JSON 往返不会有信息损失。
 */
export function toPlainPack(pack: Pack): Pack {
  return JSON.parse(JSON.stringify(pack)) as Pack
}
