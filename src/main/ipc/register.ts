/**
 * IPC 注册。渲染进程只能通过这里定义的通道访问数据，没有 Node 权限。
 *
 * 命名约定 `域:动作`，与 preload 暴露的 window.api 一一对应。
 */
import { BrowserWindow, app, dialog, ipcMain, shell } from 'electron'
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { buildPack, parseExamText } from '@shared/import-parser'
import {
  IMPORT_EXTENSIONS,
  autoMinutes,
  guessMetaFromName,
  guessSkillsFromParse,
  guessStationFromText,
  htmlToText,
  isHtml,
  isImportable,
  titleFromMeta
} from '@shared/import-batch'
import type {
  AnswerMap,
  Attempt,
  BatchFile,
  BatchItemResult,
  BatchOptions,
  BatchPick,
  BatchResult,
  DrillGrade,
  DrillMode,
  ImportResult,
  Pack,
  PackSummary,
  Settings
} from '@shared/types'
import * as content from '../content/loader'
import { loadExamWords } from '../content/exam-words'
import { loadLexicon } from '../content/lexicon'
import { validatePack } from '../content/validate'
import { gradePack } from '../domain/judge'
import { contentDir, dataRoot } from '../paths'
import { overview, stationProgress } from '../store/stats'
import * as user from '../store/user'
import * as wordStore from '../store/words'

/** 导入的内容包 id 只能是小写字母数字和连字符：它会被直接当文件名用 */
const PACK_ID_SAFE = /^[a-z0-9][a-z0-9-]{1,48}$/
/** 粘贴文本上限，防止一份几 MB 的 PDF 文本把解析和渲染卡死 */
const MAX_IMPORT_BYTES = 2_000_000
/** 一次批量导入最多吃多少个文件：再多就是整库搬家，该分批来 */
const MAX_BATCH_FILES = 600
/** 文件夹递归深度上限，防止软链环把扫描挂死 */
const MAX_WALK_DEPTH = 6
/** 文件夹扫描时跳过的系统垃圾目录 */
const SKIP_DIRS = new Set(['node_modules', '.git', '__MACOSX', '.idea', '.vscode', 'dist', 'build'])

/**
 * 批量导入选中的文件暂存在主进程。
 *
 * 为什么不用「把正文回传渲染层、导入时再传回来」：几百个文件、每个几十万字，
 * 结构化成两个来回会把 IPC 序列化拖到卡死，正文也没必要进渲染层。改成发个句柄，
 * 导入时按句柄取。
 */
interface BatchSession {
  files: BatchFile[]
  skipped: number
  at: number
}
const batchSessions = new Map<string, BatchSession>()
/** 只留最近几批：用户来回换文件夹时旧批次根本用不上，留着白占几十兆内存 */
const MAX_BATCH_SESSIONS = 4

function putBatchSession(files: BatchFile[], skipped: number): BatchPick {
  const token = `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
  batchSessions.set(token, { files, skipped, at: Date.now() })
  while (batchSessions.size > MAX_BATCH_SESSIONS) {
    const oldest = [...batchSessions.entries()].sort((a, b) => a[1].at - b[1].at)[0]
    if (!oldest) break
    batchSessions.delete(oldest[0])
  }
  return {
    token,
    files: files.map((f) => ({ name: f.name, size: Buffer.byteLength(f.text, 'utf8') })),
    skipped
  }
}

/** 单个文件读成 BatchFile；读不了（编码怪、被占用、太大）就返回 null 让上层计进跳过数 */
function readOne(file: string): BatchFile | null {
  try {
    const size = statSync(file).size
    if (size > MAX_IMPORT_BYTES || size === 0) return null
    const raw = readFileSync(file, 'utf8')
    // 二进制文件强行当 utf8 读会得到一堆替换符，直接判死比让解析器瞎猜好
    if (raw.includes('\u0000')) return null
    return { name: basename(file), path: file, text: raw }
  } catch {
    return null
  }
}

/** 递归扫文件夹，返回可导入文件与跳过计数 */
function walkFolder(root: string): { files: BatchFile[]; skipped: number } {
  const files: BatchFile[] = []
  let skipped = 0

  const walk = (dir: string, depth: number): void => {
    if (depth > MAX_WALK_DEPTH || files.length >= MAX_BATCH_FILES) return
    let entries: string[]
    try {
      entries = readdirSync(dir)
    } catch {
      return
    }
    for (const name of entries) {
      if (files.length >= MAX_BATCH_FILES) return
      if (name.startsWith('.')) continue
      const full = join(dir, name)
      let isDir = false
      try {
        isDir = statSync(full).isDirectory()
      } catch {
        continue
      }
      if (isDir) {
        if (!SKIP_DIRS.has(name)) walk(full, depth + 1)
        continue
      }
      if (!isImportable(name)) {
        skipped++
        continue
      }
      const got = readOne(full)
      if (got) files.push(got)
      else skipped++
    }
  }

  walk(root, 0)
  return { files, skipped }
}

function toSummary(pack: Pack, progress: Map<string, { best: number | null; last: string | null }>): PackSummary {
  const hit = progress.get(pack.id)
  return {
    id: pack.id,
    title: pack.title,
    subtitle: pack.subtitle,
    level: pack.level,
    topic: pack.topic,
    skills: pack.skills,
    station: pack.station,
    series: pack.series,
    estimatedMinutes: pack.estimatedMinutes,
    questionCount: pack.questions.length,
    bestAccuracy: hit?.best ?? null,
    lastPracticedAt: hit?.last ?? null,
    imported: pack.meta.author === '用户导入'
  }
}

function findWindow(): BrowserWindow | null {
  return BrowserWindow.getAllWindows()[0] ?? null
}

export function registerIpc(): void {
  // ---- 应用 ------------------------------------------------------------------
  ipcMain.handle('app:info', () => ({
    name: 'LexiVerse X',
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    dataDir: dataRoot(),
    isDev: !app.isPackaged
  }))

  ipcMain.handle('app:openDataDir', async () => {
    await shell.openPath(dataRoot())
  })

  ipcMain.handle('app:quit', () => {
    app.quit()
  })

  ipcMain.handle('app:minimize', () => {
    findWindow()?.minimize()
  })

  ipcMain.handle('app:toggleMaximize', () => {
    const win = findWindow()
    if (!win) return false
    if (win.isMaximized()) {
      win.unmaximize()
      return false
    }
    win.maximize()
    return true
  })

  ipcMain.handle('app:isMaximized', () => findWindow()?.isMaximized() ?? false)

  // ---- 题库 ------------------------------------------------------------------
  ipcMain.handle('library:list', () => {
    const progress = user.packProgress()
    return content.loadAll().map((p) => toSummary(p, progress))
  })

  ipcMain.handle('library:get', (_e, packId: string) => content.getPack(packId))

  ipcMain.handle('library:reload', () => {
    content.invalidate()
    const packs = content.loadAll(true)
    return packs.length
  })

  ipcMain.handle('library:stations', () => stationProgress())

  /**
   * 删除内容包。
   *
   * 只允许删用户自己导入的（meta.author === '用户导入'）。内置原创包是售卖主体的
   * 一部分，删掉会让人以为软件缺内容，所以这里直接拒绝。
   */
  ipcMain.handle('library:remove', (_e, packId: string): ImportResult => {
    if (!PACK_ID_SAFE.test(String(packId))) return { ok: false, error: '内容包 id 不合法' }
    const pack = content.getPack(packId)
    if (!pack) return { ok: false, error: '内容包不存在' }
    if (pack.meta.author !== '用户导入') {
      return { ok: false, error: '内置内容包不能删除' }
    }
    const file = join(contentDir(), `${packId}.json`)
    if (!existsSync(file)) return { ok: false, error: '文件已不存在，可能已被手动删除' }
    try {
      unlinkSync(file)
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
    content.invalidate()
    content.loadAll(true)
    // 跟着清掉这套卷的练习记录 / 错题 / 收藏 / 笔记，否则会留下打不开的孤儿条目
    user.purgePack(packId)
    return { ok: true, packId }
  })

  // ---- 导入：把用户自己的材料解析成内容包 --------------------------------------
  ipcMain.handle('importer:pickFile', async () => {
    const win = findWindow()
    const res = win
      ? await dialog.showOpenDialog(win, {
          title: '选择试卷文本',
          filters: [{ name: '文本文件', extensions: ['txt', 'md', 'text', 'csv'] }],
          properties: ['openFile']
        })
      : await dialog.showOpenDialog({
          title: '选择试卷文本',
          filters: [{ name: '文本文件', extensions: ['txt', 'md', 'text', 'csv'] }],
          properties: ['openFile']
        })
    if (res.canceled) return null
    const file = res.filePaths[0]
    if (!file) return null
    try {
      const text = readFileSync(file, 'utf8')
      return { name: basename(file), text: text.slice(0, MAX_IMPORT_BYTES) }
    } catch (err) {
      throw new Error(`读取失败：${err instanceof Error ? err.message : String(err)}`)
    }
  })

  ipcMain.handle('importer:save', (_e, raw: unknown): ImportResult => {
    const got = validatePack(raw)
    if ('error' in got) return { ok: false, error: `内容包格式不对：${got.error}` }
    const pack = got.pack

    if (!PACK_ID_SAFE.test(pack.id)) return { ok: false, error: '内容包 id 只能是小写字母、数字和连字符' }
    if (pack.questions.length === 0) return { ok: false, error: '没有可保存的题目' }
    if (pack.passages.length === 0) return { ok: false, error: '没有可保存的材料' }

    const file = join(contentDir(), `${pack.id}.json`)
    if (existsSync(file)) return { ok: false, error: '同名内容包已存在，请换个名字或先删除旧的' }

    try {
      writeFileSync(file, JSON.stringify(pack, null, 2) + '\n', 'utf8')
    } catch (err) {
      return { ok: false, error: `写入失败：${err instanceof Error ? err.message : String(err)}` }
    }

    content.invalidate()
    content.loadAll(true)
    return { ok: true, packId: pack.id, questions: pack.questions.length }
  })

  // ---- 批量导入 --------------------------------------------------------------
  // 一次几百个文件，逐个独立成败：一个坏文件不能拖垮整批，也不能让用户只看到
  // 一个「失败」而不知道是哪个。所以每行都回传自己的结果。

  ipcMain.handle('importer:pickFiles', async (): Promise<BatchPick | null> => {
    // 自动化验收用：正常运行时这个变量不存在，一律走系统对话框
    const injected = process.env.LEXI_BATCH_TEST_DIR
    if (injected) {
      const { files, skipped } = walkFolder(injected)
      return putBatchSession(files, skipped)
    }

    const opts: Electron.OpenDialogOptions = {
      title: '选择试卷文件（可多选）',
      filters: [
        { name: '试卷文件', extensions: [...IMPORT_EXTENSIONS] },
        { name: '所有文件', extensions: ['*'] }
      ],
      properties: ['openFile', 'multiSelections']
    }
    const win = findWindow()
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (res.canceled || res.filePaths.length === 0) return null

    const files = res.filePaths.map((p) => readOne(p)).filter((f): f is BatchFile => f !== null)
    return putBatchSession(files, res.filePaths.length - files.length)
  })

  ipcMain.handle('importer:pickFolder', async (): Promise<BatchPick | null> => {
    // 同上：仅自动化验收时由环境变量注入目录
    const injected = process.env.LEXI_BATCH_TEST_DIR
    if (injected) {
      const { files, skipped } = walkFolder(injected)
      return putBatchSession(files, skipped)
    }

    const opts: Electron.OpenDialogOptions = {
      title: '选择存放试卷的文件夹',
      properties: ['openDirectory']
    }
    const win = findWindow()
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (res.canceled || !res.filePaths[0]) return null

    const { files, skipped } = walkFolder(res.filePaths[0])
    return putBatchSession(files, skipped)
  })

  ipcMain.handle(
    'importer:importBatch',
    (_e, token: unknown, options: unknown): BatchResult => {
      const session = batchSessions.get(String(token ?? ''))
      if (!session) {
        return {
          items: [],
          total: 0,
          saved: 0,
          failed: 0,
          notes: ['这批文件的暂存已经过期（软件重启过？），请重新选择文件']
        }
      }
      const list = session.files
      const opts = (options ?? {}) as BatchOptions
      const items: BatchItemResult[] = []
      const notes: string[] = []
      if (session.skipped > 0) {
        notes.push(`有 ${session.skipped} 个文件不是 txt/md/csv/html 或读不出来，已跳过`)
      }

      // 同一个毫秒里连续建包，纯时间戳会撞 id；这里自己发号，保证整批唯一
      const stamp = Date.now().toString(36)
      let seq = 0
      const usedTitles = new Set(
        content
          .loadAll()
          .map((p) => p.title)
          .filter(Boolean)
      )

      for (const f of list) {
        const name = String(f?.name ?? '(未命名文件)')
        const raw = typeof f?.text === 'string' ? f.text : ''
        try {
          if (!raw.trim()) {
            items.push({ name, ok: false, error: '文件是空的' })
            continue
          }

          const text = isHtml(name) ? htmlToText(raw) : raw
          if (!text.trim()) {
            items.push({ name, ok: false, error: '从网页里没有提取到任何文字' })
            continue
          }

          const parsed = parseExamText(text)
          if (parsed.stats.questions === 0) {
            items.push({ name, ok: false, error: '没有识别到题目（检查题号是不是 1. / 1、 这种格式）' })
            continue
          }

          const meta = guessMetaFromName(name)
          const title = titleFromMeta(meta, name)
          // 同名卷子加序号，避免库里出现两个一模一样看不出区别的标题
          let finalTitle = title
          let dup = 2
          while (usedTitles.has(finalTitle)) finalTitle = `${title} (${dup++})`
          usedTitles.add(finalTitle)

          const { pack } = buildPack(parsed, {
            title: finalTitle,
            station: meta.station ?? guessStationFromText(text, opts.station ?? 'cet4'),
            level: opts.level ?? 'B1',
            estimatedMinutes: autoMinutes(parsed.stats.questions),
            skills: guessSkillsFromParse(parsed),
            dropUnanswered: opts.dropUnanswered !== false,
            packId: `imp-${stamp}-${(seq++).toString(36)}`
          })

          const got = validatePack(pack)
          if ('error' in got) {
            items.push({ name, ok: false, error: `内容包格式不对：${got.error}` })
            continue
          }
          if (got.pack.questions.length === 0) {
            items.push({ name, ok: false, error: '题目都被跳过了（可能是全都没有答案）' })
            continue
          }

          writeFileSync(join(contentDir(), `${got.pack.id}.json`), JSON.stringify(got.pack, null, 2) + '\n', 'utf8')
          items.push({
            name,
            ok: true,
            packId: got.pack.id,
            title: got.pack.title,
            questions: got.pack.questions.length,
            skipped: Math.max(0, parsed.stats.questions - got.pack.questions.length)
          })
        } catch (err) {
          items.push({ name, ok: false, error: err instanceof Error ? err.message : String(err) })
        }
      }

      const saved = items.filter((i) => i.ok).length
      if (saved > 0) {
        content.invalidate()
        content.loadAll(true)
      }
      if (list.length > 30) notes.push(`一次导入 ${saved} 套，量比较大，建议先抽查两套再继续`)
      return { items, total: list.length, saved, failed: items.length - saved, notes }
    }
  )

  // ---- 练习 ------------------------------------------------------------------
  ipcMain.handle('practice:start', (_e, packId: string): Attempt => {
    const pack = content.getPack(packId)
    if (!pack) throw new Error(`内容包不存在: ${packId}`)
    const attempt = user.createAttempt(packId)
    attempt.total = pack.questions.length
    return attempt
  })

  ipcMain.handle('practice:save', (_e, packId: string, answers: AnswerMap) => {
    user.saveDraft(packId, answers)
  })

  ipcMain.handle('practice:submit', (_e, packId: string, answers: AnswerMap) => {
    const pack = content.getPack(packId)
    if (!pack) throw new Error(`内容包不存在: ${packId}`)

    const result = gradePack(pack, answers)
    const activity = result.details.filter((d) => !d.manual)
    const accuracy = activity.length ? result.correct / activity.length : 0

    user.finishAttempt(
      packId,
      answers,
      pack.questions.length,
      result.correct,
      accuracy,
      result.details.map((d) => ({
        questionId: d.questionId,
        correct: d.correct,
        manual: d.manual
      }))
    )

    for (const d of result.details) {
      if (d.manual) continue
      if (d.correct) user.recordCorrect(d.questionId)
      else user.recordWrong(d.questionId, packId)
    }

    return { ...result, accuracy }
  })

  ipcMain.handle('practice:attempts', (_e, packId: string) => user.listAttempts(packId))

  // ---- 错题 / 收藏 / 笔记 ------------------------------------------------------
  ipcMain.handle('wrong:list', () => {
    const index = new Map<string, { stem: string; title: string }>()
    for (const pack of content.loadAll()) {
      for (const q of pack.questions) index.set(q.id, { stem: q.stem, title: pack.title })
    }
    return user.listWrong().map((w) => ({
      questionId: w.questionId,
      packId: w.packId,
      packTitle: index.get(w.questionId)?.title ?? w.packId,
      stem: index.get(w.questionId)?.stem ?? '（该题已随内容包移除）',
      wrongCount: w.wrongCount,
      lastWrongAt: w.lastWrongAt,
      mastered: w.mastered
    }))
  })

  ipcMain.handle('wrong:setMastered', (_e, questionId: string, mastered: boolean) => {
    user.setMastered(questionId, mastered)
  })

  ipcMain.handle('favorite:list', () => {
    const index = new Map<string, { stem: string; title: string }>()
    for (const pack of content.loadAll()) {
      for (const q of pack.questions) index.set(q.id, { stem: q.stem, title: pack.title })
    }
    return user.listFavorites().map((f) => ({
      questionId: f.questionId,
      packId: f.packId,
      packTitle: index.get(f.questionId)?.title ?? f.packId,
      stem: index.get(f.questionId)?.stem ?? '（该题已随内容包移除）',
      createdAt: f.createdAt
    }))
  })

  ipcMain.handle('favorite:toggle', (_e, questionId: string, packId: string) =>
    user.toggleFavorite(questionId, packId)
  )

  ipcMain.handle('note:list', () => {
    const index = new Map<string, { stem: string; title: string }>()
    for (const pack of content.loadAll()) {
      for (const q of pack.questions) index.set(q.id, { stem: q.stem, title: pack.title })
    }
    return user.listNotes().map((n) => ({
      questionId: n.questionId,
      packId: n.packId,
      packTitle: index.get(n.questionId)?.title ?? n.packId,
      stem: index.get(n.questionId)?.stem ?? '（该题已随内容包移除）',
      text: n.text,
      updatedAt: n.updatedAt
    }))
  })

  ipcMain.handle('note:save', (_e, questionId: string, packId: string, text: string) => {
    user.saveNote(questionId, packId, text)
  })

  // ---- 词网 ------------------------------------------------------------------
  ipcMain.handle('lexicon:get', () => loadLexicon())

  // ---- 词表（由自建词网派生） --------------------------------------------------
  ipcMain.handle('examWords:get', () => loadExamWords())

  // ---- 背单词 / 默写 ----------------------------------------------------------
  ipcMain.handle('words:queue', (_e, mode: DrillMode, exam: string, limit: number) =>
    wordStore.queue(mode, exam, limit)
  )

  ipcMain.handle('words:grade', (_e, word: string, rating: DrillGrade) =>
    wordStore.grade(word, rating)
  )

  ipcMain.handle('words:spell', (_e, word: string, input: string) =>
    wordStore.spell(word, input)
  )

  ipcMain.handle('words:star', (_e, word: string) => wordStore.star(word))

  ipcMain.handle('words:reset', (_e, word?: string) => wordStore.reset(word))

  ipcMain.handle('words:stats', (_e, exam: string) => wordStore.stats(exam))

  // ---- 统计与设置 --------------------------------------------------------------
  ipcMain.handle('stats:overview', () => overview())

  ipcMain.handle('stats:recent', (_e, limit: number) => {
    const byId = new Map(content.loadAll().map((p) => [p.id, p]))
    return user
      .listAttempts()
      .filter((a) => a.finishedAt)
      // 包已经不在磁盘上的记录直接不列：标题只能退回原始 packId，点进去也是空页
      .filter((a) => byId.has(a.packId))
      .slice(0, Math.max(1, Math.min(50, limit || 8)))
      .map((a) => {
        const pack = byId.get(a.packId)
        return {
          id: a.id,
          packId: a.packId,
          packTitle: pack?.title ?? a.packId,
          station: pack?.station ?? 'cet4',
          finishedAt: a.finishedAt as string,
          total: a.total,
          correct: a.correct,
          accuracy: a.accuracy ?? (a.total ? a.correct / a.total : 0)
        }
      })
  })

  ipcMain.handle('settings:get', () => user.getSettings())

  ipcMain.handle('settings:save', (_e, next: Settings) => user.saveSettings(next))
}
