/**
 * 解析文本 → 可渲染的行。
 *
 * 题目解析是纯文本，回车分节、每节以 `【答案】`「【定位】」这类短标签开头，
 * 选项行以 ✓/✗ 打头。整段丢进一个 `<p>` 会糊成一片，这里拆成带语义的行，
 * 让界面能把标签、正确项、错误项分别着色。纯函数，主进程与渲染进程都能用。
 */
export interface ExplainLine {
  /** 行首的【标签】，如 `【定位】` */
  sec?: string
  /** 标签之后的内容 */
  body?: string
  /** 无标签的整行文本 */
  text?: string
  /** 选项判定：✓ 正确 / ✗ 排除 */
  tone?: 'ok' | 'bad'
}

const SEC_RE = /^(【[^】]{1,6}】)([\s\S]*)$/

export function splitExplain(raw: string | undefined | null): ExplainLine[] {
  if (!raw) return []
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const m = line.match(SEC_RE)
      if (m) return { sec: m[1], body: m[2] }
      if (line.startsWith('✓')) return { text: line, tone: 'ok' as const }
      if (line.startsWith('✗')) return { text: line, tone: 'bad' as const }
      return { text: line }
    })
}
