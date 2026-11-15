/**
 * 批量导入用的辅助纯函数。
 *
 * 单个文件走粘贴时，用户会自己填卷名、挑星港；一次拖进来两百个文件就不能一个个问了，
 * 只能从「文件名 + 卷面正文」里推断。推断错了也不算灾难 —— 库里还能改，标题也看得见。
 *
 * 这个文件不依赖 Node，主进程和渲染层共用一套推断逻辑，避免两边结果不一致。
 */
import type { SkillId, StationId } from './types'
import type { ParseResult } from './import-parser'

/** 能直接吃的扩展名 */
export const IMPORT_EXTENSIONS = ['txt', 'md', 'markdown', 'text', 'csv', 'html', 'htm'] as const

export function extOf(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name.trim())
  return m?.[1] ? m[1].toLowerCase() : ''
}

export function isImportable(name: string): boolean {
  const ext = extOf(name)
  return (IMPORT_EXTENSIONS as readonly string[]).includes(ext)
}

export function isHtml(name: string): boolean {
  const ext = extOf(name)
  return ext === 'html' || ext === 'htm'
}

// ---- 网页另存文件 -------------------------------------------------------------

const ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  middot: '·',
  times: '×',
  rarr: '→',
  larr: '←'
}

function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, body: string) => {
    const key = body.toLowerCase()
    if (key.startsWith('#x')) {
      const code = Number.parseInt(key.slice(2), 16)
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole
    }
    if (key.startsWith('#')) {
      const code = Number.parseInt(key.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole
    }
    return ENTITIES[key] ?? whole
  })
}

/** 这些块里的内容整段不要（脚本、样式、注释、隐藏元素） */
const DROP_BLOCKS =
  /<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>|<noscript\b[\s\S]*?<\/noscript\s*>|<svg\b[\s\S]*?<\/svg\s*>|<!--[\s\S]*?-->/gi

/** 块级标签视作换行，行内标签视作空串 */
const BLOCK_TAGS =
  /<\/?(?:p|div|section|article|header|footer|main|aside|nav|ul|ol|li|dl|dt|dd|table|thead|tbody|tr|td|th|h[1-6]|blockquote|pre|hr|form|fieldset|figure|figcaption|br)\b[^>]*>/gi

/**
 * 网页另存文件转纯文本。
 *
 * 只做「结构 → 换行」的降级，不做正文抽取 —— 抽取要靠可读性算法，猜错了会把题干吞掉；
 * 宁可多留几行噪音，交给 import-parser 里的 `isCopyNoise` 逐行过滤，出问题也看得见。
 */
export function htmlToText(html: string): string {
  if (!html) return ''
  let s = html.replace(DROP_BLOCKS, '\n')

  // <td> 之间补空格，否则同一行的单元格会粘成一个词
  s = s.replace(/<\/t[dh]\s*>/gi, ' ')
  s = s.replace(BLOCK_TAGS, '\n')
  s = s.replace(/<[^>]+>/g, '')
  s = decodeEntities(s)
  s = s.replace(/\r\n?/g, '\n')

  return s
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0\u3000]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

// ---- 文件名推断 -------------------------------------------------------------

export interface NameMeta {
  /** 去掉扩展名与多余标记后的卷名 */
  title: string
  station?: StationId
  year?: number
  month?: number
  /** 第几套；文件名里写了「第一套/套1/set1/A」时为 1…，没写就是 undefined */
  setIndex?: number
}

const CN_NUM: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10
}

function toNumber(token: string): number | undefined {
  if (/^\d+$/.test(token)) return Number(token)
  return CN_NUM[token]
}

/**
 * 从文件名里拆出「年份 / 月份 / 第几套 / 星港」。
 *
 * 见过的命名方式（都实测过）：
 *   2024-12-cet6-1.txt / 2024年12月六级真题（第一套）.md / CET4_2023_06_A.txt
 *   考研英语一 2021 Text1.txt / 2019.12四级第二套.html
 */
export function guessMetaFromName(fileName: string): NameMeta {
  const base = fileName.replace(/\.[a-z0-9]+$/i, '').trim()
  const out: NameMeta = { title: base }

  const year = /(?<!\d)((?:19|20)\d{2})(?!\d)/.exec(base)
  if (year?.[1]) out.year = Number(year[1])

  // 月份：优先「年」后面那个数，其次是 2024-12 这种连字符写法
  const monthAfterYear =
    /(?:19|20)\d{2}\s*[年\-.·_]\s*(\d{1,2})(?!\d)/.exec(base) ??
    /(?:19|20)\d{2}[年\-.·_]\s*(\d{1,2})/.exec(base)
  if (monthAfterYear?.[1]) {
    const m = Number(monthAfterYear[1])
    if (m >= 1 && m <= 12) out.month = m
  }

  // 星港：考研 > 六级 > 四级，先判更具体的
  if (/考研|研究生入学|postgrad/i.test(base)) out.station = 'postgrad'
  else if (/六级|cet[\s_-]?6|band\s*6/i.test(base)) out.station = 'cet6'
  else if (/四级|cet[\s_-]?4|band\s*4/i.test(base)) out.station = 'cet4'

  // 第几套：第一套 / 第2套 / set3 / 套 4 / 末尾单独的 _A
  const cnSet = /第\s*([一二三四五六七八九十\d])\s*套/.exec(base)
  const setWord = /\b(?:set|卷)\s*([一二三四五六七八九十\d])\b/i.exec(base)
  const trailing = /[_\-—]([a-d])$/i.exec(base)
  if (cnSet?.[1]) out.setIndex = toNumber(cnSet[1])
  else if (setWord?.[1]) out.setIndex = toNumber(setWord[1])
  else if (trailing?.[1]) out.setIndex = trailing[1].toUpperCase().charCodeAt(0) - 64

  return out
}

/** 卷名兜底：文件名太短（如 `1.txt`）时用这个，总比叫「1」强 */
export function titleFromMeta(meta: NameMeta, fallback = '我的试卷'): string {
  const t = meta.title.replace(/\s+/g, ' ').trim()
  return t.length >= 2 ? t : fallback
}

// ---- 正文推断 ---------------------------------------------------------------

export function guessStationFromText(text: string, fallback: StationId = 'cet4'): StationId {
  const head = text.slice(0, 600)
  if (/考研|研究生入学|postgraduate\s+entrance/i.test(head)) return 'postgrad'
  if (/六级|CET[\s-]?6|College\s+English\s+Test\s*[-—]?\s*6/i.test(head)) return 'cet6'
  if (/四级|CET[\s-]?4|College\s+English\s+Test\s*[-—]?\s*4/i.test(head)) return 'cet4'
  return fallback
}

export function guessSkillsFromParse(r: ParseResult): SkillId[] {
  const titles = r.sections.map((s) => String(s.title ?? '')).join(' ')
  const out: SkillId[] = []
  if (/Conversation|News\s*Report|Lecture|Talk|Recording|Conversations?/i.test(titles)) {
    out.push('listening')
  }
  // 全是「Passage / Text」这种阅读材料时，或者有选项的题占多数，都按阅读归类
  if (out.length === 0 || r.stats.withOptions > 0) out.push('reading')
  return out
}

/** 四六级一套 125–130 分钟，模板卷按题量折算，最少 5 分钟 */
export function autoMinutes(questionCount: number): number {
  return Math.max(5, Math.min(180, Math.round((questionCount * 1.6 + 8) / 5) * 5))
}
