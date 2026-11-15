/**
 * 极简 HTML 解析：够用即止。
 *
 * 抓取的页面是 Astro 静态输出，结构规整、标签闭合，不需要容错到浏览器级别。
 * 只做三件事：建树、按条件查元素、取纯文本（可把 <u> 还原成挖空标记）。
 * 不引第三方依赖，避免给打包链路加负担 —— 这几个脚本不进产物。
 */

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr'
])

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘',
  ldquo: '“', rdquo: '”', times: '×', middot: '·', deg: '°', shy: ''
}

export function decodeEntities(s) {
  return s.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (all, body) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X'
      const code = parseInt(hex ? body.slice(2) : body.slice(1), hex ? 16 : 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : all
    }
    const v = NAMED[body.toLowerCase()]
    return v === undefined ? all : v
  })
}

function parseAttrs(raw) {
  const attrs = {}
  for (const m of raw.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    const key = m[1]
    if (!key) continue
    attrs[key] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '')
  }
  return attrs
}

export function parseHTML(html) {
  const root = { tag: '#root', attrs: {}, children: [] }
  const stack = [root]
  const tagRe =
    /<!--[\s\S]*?-->|<![^>]*>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g
  let last = 0
  let m
  while ((m = tagRe.exec(html))) {
    if (m.index > last) {
      const raw = html.slice(last, m.index)
      if (raw) stack[stack.length - 1].children.push({ text: decodeEntities(raw) })
    }
    last = tagRe.lastIndex
    if (m[1]) {
      const tag = m[1].toLowerCase()
      let i = stack.length - 1
      while (i > 0 && stack[i].tag !== tag) i -= 1
      if (i > 0) stack.length = i
    } else if (m[2]) {
      const tag = m[2].toLowerCase()
      const node = { tag, attrs: parseAttrs(m[3] || ''), children: [] }
      const parent = stack[stack.length - 1]
      node.parent = parent
      parent.children.push(node)
      if (!VOID_TAGS.has(tag) && m[4] !== '/') stack.push(node)
    }
  }
  if (last < html.length) {
    const raw = html.slice(last)
    if (raw) stack[stack.length - 1].children.push({ text: decodeEntities(raw) })
  }
  return root
}

export const isEl = (n) => Boolean(n && n.tag && n.tag !== '#root')

export function* walk(node) {
  for (const child of node.children || []) {
    if (isEl(child)) {
      yield child
      yield* walk(child)
    }
  }
}

export function findAll(node, pred) {
  const out = []
  for (const el of walk(node)) if (pred(el)) out.push(el)
  return out
}

export const hasClass = (el, name) => (el.attrs?.class || '').split(/\s+/).includes(name)

export const squash = (s) =>
  s.replace(/[ \t\u00a0\u3000]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim()

export const flat = (s) => squash(s).replace(/\n+/g, ' ')

/** 取纯文本；blanks=true 时把 <u>n</u> 还原成 ___( n )___ 挖空标记 */
export function textOf(node, blanks = false) {
  let out = ''
  for (const child of node.children || []) {
    if (child.text !== undefined) out += child.text
    else if (child.tag === 'br') out += '\n'
    else if (child.tag === 'u') {
      const inner = textOf(child, false).trim()
      out += blanks && inner ? `___( ${inner} )___` : inner
    } else if (child.tag === 'script' || child.tag === 'style') continue
    else out += textOf(child, blanks)
  }
  return out
}
