/**
 * 词表。
 *
 * 程序不内置任何第三方词表：唯一来源是自建的 `lexicon.json`（主题词网），
 * 这里把它按主题转成「词表 → 词条」的结构，供背单词与分级浏览复用。
 *
 * 之所以不直接让调用方读 lexicon：背单词只关心 word/pos/def/level/rank，
 * 词网还要例句和构词线索，两者的最小字段集不一样。中间加一层映射，
 * 以后换词源（比如用户自己导入）只改这一个文件。
 */
import type { ExamWord, ExamWordList, ExamWords } from '@shared/types'
import { LEVEL_ORDER } from '@shared/types'
import { loadLexicon } from './lexicon'

let cache: ExamWords | null = null

export function loadExamWords(force = false): ExamWords {
  if (cache && !force) return cache

  const lexicon = loadLexicon(force)
  const byTheme = new Map<string, ExamWord[]>()
  let rank = 0

  // 先按等级排序再编名次：背单词的「新词」队列按 rank 升序发牌，
  // 等级低的先学才是正收益，主题内的书写顺序没有教学意义。
  const ordered = [...lexicon.words].sort(
    (a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)
  )

  for (const w of ordered) {
    rank += 1
    const key = w.theme || 'other'
    const list = byTheme.get(key) ?? []
    list.push({
      word: w.word,
      pos: w.pos ?? '',
      def: w.meaning,
      cefr: w.level,
      // 自建词表没有语料频次，留 0；界面不再展示「句频」
      count: 0,
      rank,
      exam: key
    })
    byTheme.set(key, list)
  }

  const lists: ExamWordList[] = lexicon.themes
    .filter((t) => (byTheme.get(t.id) ?? []).length > 0)
    .map((t) => ({
      exam: t.id,
      name: t.name,
      hint: '',
      url: '',
      words: byTheme.get(t.id) ?? []
    }))

  cache = {
    lists,
    meta: {
      author: '语穹',
      license: '原创词条',
      provenance: '词条、释义与例句均由本项目原创撰写，可在 data/lexicon.json 中自行增补。',
      note: '词表来自自建主题词网'
    }
  }
  return cache
}

/** 词表更新后（改了 lexicon.json）要重建缓存 */
export function invalidateExamWords(): void {
  cache = null
}
