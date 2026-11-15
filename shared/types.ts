/**
 * 语穹 X · 共享类型契约
 *
 * 主进程与渲染进程都从这里取类型，IPC 两端因此不会漂移。
 * 这里是纯类型，不含运行时值 —— 运行时校验在 main/domain/validate.ts。
 */

/** 能力维度：一套训练内容可以同时练多项 */
export type SkillId = 'vocab' | 'grammar' | 'listening' | 'reading' | 'writing' | 'translation'

export const SKILL_LABEL: Record<SkillId, string> = {
  vocab: '词汇',
  grammar: '语法',
  listening: '听力',
  reading: '阅读',
  writing: '写作',
  translation: '翻译'
}

/** CEFR 难度分级，比「四级/六级」更适合原创训练库 */
export type Level = 'A1' | 'A2' | 'B1' | 'B2' | 'C1'

export const LEVEL_ORDER: Level[] = ['A1', 'A2', 'B1', 'B2', 'C1']

/** 星港：内容分区。具体坐标与配色见 shared/stations.ts */
export type StationId = 'cet4' | 'cet6' | 'postgrad' | 'elite' | 'mock' | 'lexicon' | 'orbit'

/** 题型：决定渲染组件与判分方式 */
export type QuestionKind =
  | 'single' // 单选
  | 'multi' // 多选
  | 'blank' // 填空（字母或词）
  | 'order' // 排序（七选五式）
  | 'short' // 简答/翻译，主观题，人工对照

export interface Option {
  key: string
  text: string
}

export interface Question {
  id: string
  kind: QuestionKind
  stem: string
  options?: Option[]
  /** 单选为 "B"；多选/排序为数组；填空为字符串；主观题为参考答案 */
  answer: string | string[]
  explain?: string
  difficulty: number
  /** 该题主要考察的能力；缺省时按所属包的 skills[0] 归属 */
  skill?: SkillId
  tags?: string[]
}

export interface Passage {
  id: string
  /** 材料类型，决定渲染样式：文章、对话、段落清单 */
  kind: 'article' | 'dialog' | 'cloze' | 'letters'
  title?: string
  /** 正文。段落数组，每段可选编号（七选五/排序题需要 A–G 标号） */
  blocks: PassageBlock[]
  translation?: string[]
  /** 随包携带的录音文件名（如 "weather.mp3"、"cet4-2024-06-1-lt12.ogg"）；有值时播放器走真实音频 */
  audio?: string
  questionIds: string[]
}

export interface PassageBlock {
  /** 段落标号，如 "A"；无标号时省略 */
  label?: string
  text: string
  /** 说话人，对话类材料用 */
  speaker?: string
}

/** 内容包元信息 —— 商业化要求每套内容都能追溯授权 */
export interface PackMeta {
  author: string
  license: string
  version: string
  createdAt: string
  /** 语料来源说明，原创生成时写明生成方式 */
  provenance: string
}

export interface Pack {
  id: string
  title: string
  subtitle?: string
  level: Level
  topic: string
  skills: SkillId[]
  /** 所属星港；旧内容包没有这个字段时按 cet4 处理 */
  station: StationId
  /** 成套卷的套号，如 "卷一"；非成套题省略 */
  series?: string
  estimatedMinutes: number
  passages: Passage[]
  questions: Question[]
  meta: PackMeta
}

/** 列表页只需要摘要，避免把整包正文搬进内存 */
export interface PackSummary {
  id: string
  title: string
  subtitle?: string
  level: Level
  topic: string
  skills: SkillId[]
  station: StationId
  series?: string
  estimatedMinutes: number
  questionCount: number
  /** 该包的历史最好正确率，0–1；没做过为 null */
  bestAccuracy: number | null
  lastPracticedAt: string | null
  /** 用户自己导入的内容包，可以在训练库里删掉 */
  imported?: boolean
}

/** 大厅右侧面板用的星港汇总 */
export interface StationProgress {
  id: StationId
  packCount: number
  questionCount: number
  practicedPacks: number
  answered: number
  /** 0–1；没有可判分记录时为 null */
  accuracy: number | null
}

// ---- 用户数据 ----------------------------------------------------------------

export interface AnswerMap {
  [questionId: string]: string | string[]
}

export interface AttemptResult {
  questionId: string
  correct: boolean
  manual?: boolean
}

export interface Attempt {
  id: string
  packId: string
  startedAt: string
  finishedAt: string | null
  answers: AnswerMap
  /** 已判分题数 / 总题数 */
  graded: number
  total: number
  correct: number
  /** 判分当时的正确率快照（已排除主观题），避免事后口径不一致 */
  accuracy?: number
  /** 逐题结果，用于按能力/难度/日期聚合统计 */
  results?: AttemptResult[]
}

export interface GradeDetail {
  questionId: string
  correct: boolean
  given: string | string[] | undefined
  expected: string | string[]
  /** 主观题（翻译/简答）需人工对照，不参与自动判分 */
  manual?: boolean
}

export interface GradeResult {
  attemptId: string
  correct: number
  total: number
  accuracy: number
  details: GradeDetail[]
}

export interface WrongItem {
  questionId: string
  packId: string
  packTitle: string
  stem: string
  wrongCount: number
  lastWrongAt: string
  mastered: boolean
}

export interface FavoriteItem {
  questionId: string
  packId: string
  packTitle: string
  stem: string
  createdAt: string
}

export interface NoteItem {
  questionId: string
  packId: string
  packTitle: string
  stem: string
  text: string
  updatedAt: string
}

export interface Settings {
  theme: 'dark' | 'light'
  /** 正文基准字号，px */
  fontSize: number
  /** 是否显示中文译文（阅读类） */
  showTranslation: boolean
  /** 做完一题是否立即显示答案 */
  instantFeedback: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  fontSize: 16,
  showTranslation: false,
  instantFeedback: false
}

// ---- 词网 --------------------------------------------------------------------

export interface LexiTheme {
  id: string
  name: string
  color: string
}

export interface LexiWord {
  word: string
  phonetic: string
  pos: string
  meaning: string
  example: string
  exampleZh: string
  theme: string
  level: Level
  /** 构词线索，如词根词缀拆解 */
  root?: string
}

export interface Lexicon {
  themes: LexiTheme[]
  words: LexiWord[]
}

/** 词表里的一个词条（由自建词网 lexicon.json 派生） */
export interface ExamWord {
  word: string
  /** 词性前缀，如 `n.` `aux.`，可能为空 */
  pos: string
  /** 简明释义（中文） */
  def: string
  /** CEFR 等级标签，如 A1 / B2 / C1 */
  cefr: string
  /** 语料频次。自建词表没有语料统计，恒为 0，界面不展示 */
  count: number
  /** 全表学习名次，按 CEFR 由低到高排 */
  rank: number
  exam: string
}

/** 一个主题下的词表 */
export interface ExamWordList {
  exam: string
  name: string
  hint: string
  url: string
  words: ExamWord[]
}

export interface ExamWords {
  lists: ExamWordList[]
  meta: {
    author?: string
    license?: string
    provenance?: string
    createdAt?: string
    note?: string
  }
}

// ---- 背单词 / 默写 -----------------------------------------------------------

/** 自评档位：不认识 / 模糊 / 认识 */
export type DrillGrade = 'again' | 'hard' | 'good'

/** 取词队列：到期复习 / 没学过的新词 / 错过的词 / 全部 */
export type DrillMode = 'due' | 'new' | 'hard' | 'all'

/**
 * 一张卡片的用户侧状态。
 *
 * 只存「学过」的词，没碰过的词不落盘 —— 整份词表一上来全写一遍文件没有意义，
 * 而且会让「新词」这个筛选条件失去意义。
 */
export interface WordCard {
  word: string
  /** 记忆阶段，对应 STAGE_GAPS 的下标 */
  stage: number
  /** 下次复习时间戳；null 表示还没排过 */
  dueAt: number | null
  /** 见过几次 */
  seen: number
  /** 自评「认识」的次数 */
  known: number
  /** 答错（自评不认识）的次数 */
  lapses: number
  /** 默写写错的次数 */
  wrong: number
  /** 最近一次交互时间戳 */
  lastAt: number
  starred: boolean
  mastered: boolean
}

/** 队列里返回给界面的一条，词条信息与卡片状态合并 */
export interface DrillCard {
  word: string
  pos: string
  def: string
  cefr: string
  count: number
  rank: number
  exam: string
  /** 一个词可能同时属于多个词库 */
  exams: string[]
  stage: number
  dueAt: number | null
  seen: number
  known: number
  lapses: number
  wrong: number
  starred: boolean
  mastered: boolean
  /** 完全没学过 */
  isNew: boolean
}

export interface DrillStats {
  /** 可选词总量（按当前筛选） */
  total: number
  /** 学过的词数 */
  learned: number
  /** 已掌握（走到最后一档） */
  mastered: number
  /** 现在到期该复习的词数 */
  due: number
  /** 默写错过的词数 */
  trouble: number
  /** 今天新学 / 复习的次数 */
  todayReviewed: number
  todayKnown: number
}

export interface DrillQueue {
  cards: DrillCard[]
  stats: DrillStats
  /** 当前筛选下还有多少词没进这屏 */
  remaining: number
}

/** 默写判分结果 */
export interface SpellResult {
  ok: boolean
  /** 差一两个字母，界面提示「再想想」而不是直接判错 */
  near: boolean
  /** 正确拼写 */
  answer: string
  card: WordCard
}

// ---- 统计 --------------------------------------------------------------------

export interface SkillStat {
  skill: SkillId
  answered: number
  correct: number
  accuracy: number
}

export interface DayStat {
  /** YYYY-MM-DD */
  date: string
  answered: number
  correct: number
}

export interface Stats {
  totalAnswered: number
  totalCorrect: number
  accuracy: number
  practicedPacks: number
  totalPacks: number
  streakDays: number
  bySkill: SkillStat[]
  byLevel: { level: Level; answered: number; accuracy: number }[]
  last14Days: DayStat[]
}

/** 星轨页用的最近练习记录，带上包名与星港，免得前端再查一次 */
export interface RecentAttempt {
  id: string
  packId: string
  packTitle: string
  station: StationId
  finishedAt: string
  total: number
  correct: number
  accuracy: number
}

// ---- IPC 契约 ----------------------------------------------------------------

export interface AppInfo {
  name: string
  version: string
  electron: string
  chrome: string
  node: string
  dataDir: string
  isDev: boolean
}

/** preload 通过 contextBridge 暴露为 window.api */
// ---- 导入 --------------------------------------------------------------------

export interface ImportResult {
  ok: boolean
  error?: string
  packId?: string
  /** 保存成功后的题目数，用于提示 */
  questions?: number
}

/** 批量导入时，一个文件就是一个候选内容包（正文只在主进程流转，不进渲染层） */
export interface BatchFile {
  name: string
  /** 磁盘上的原始路径，仅用于在结果里定位问题文件 */
  path?: string
  text: string
}

/** 选完文件后回给渲染层的清单：只有元信息，正文留在主进程内存里 */
export interface BatchPickFile {
  name: string
  /** 字节数，用来提示「这个文件太大可能被截断」 */
  size: number
}

export interface BatchPick {
  /** 取这批文件的句柄，importBatch 时带回来 */
  token: string
  files: BatchPickFile[]
  /** 扫描阶段就被跳过的文件数（不支持的类型 / 空文件 / 太大） */
  skipped: number
}

/** 批量导入每一行的结果 */
export interface BatchItemResult {
  name: string
  ok: boolean
  packId?: string
  title?: string
  questions?: number
  /** 被跳过（缺答案）的题数 */
  skipped?: number
  error?: string
}

export interface BatchResult {
  items: BatchItemResult[]
  total: number
  saved: number
  failed: number
  /** 整体层面的提示，比如「文件夹里有 3 个 pdf 被忽略」 */
  notes: string[]
}

export interface BatchOptions {
  /** 文件名里没写星港时用这个 */
  station: StationId
  level: Level
  /** 缺答案的题：剔除，还是存成主观题 */
  dropUnanswered: boolean
}

export interface LexiApi {
  app: {
    info(): Promise<AppInfo>
    openDataDir(): Promise<void>
    quit(): Promise<void>
    minimize(): Promise<void>
    toggleMaximize(): Promise<boolean>
    isMaximized(): Promise<boolean>
  }
  library: {
    list(): Promise<PackSummary[]>
    get(packId: string): Promise<Pack | null>
    reload(): Promise<number>
    stations(): Promise<StationProgress[]>
    remove(packId: string): Promise<ImportResult>
  }
  importer: {
    /** 打开文件对话框读纯文本；用户取消返回 null */
    pickFile(): Promise<{ name: string; text: string } | null>
    /** 保存解析好的内容包到工作目录 */
    save(pack: Pack): Promise<ImportResult>
    /** 多选文件（txt/md/csv/html）；取消返回 null */
    pickFiles(): Promise<BatchPick | null>
    /** 选一个文件夹，递归扫出其中所有可导入文件；取消返回 null */
    pickFolder(): Promise<BatchPick | null>
    /** 按句柄逐个解析并落盘，返回每一行的成败 */
    importBatch(token: string, options: BatchOptions): Promise<BatchResult>
  }
  practice: {
    start(packId: string): Promise<Attempt>
    save(packId: string, answers: AnswerMap): Promise<void>
    submit(packId: string, answers: AnswerMap): Promise<GradeResult>
    attempts(packId: string): Promise<Attempt[]>
  }
  wrong: {
    list(): Promise<WrongItem[]>
    setMastered(questionId: string, mastered: boolean): Promise<void>
  }
  favorite: {
    list(): Promise<FavoriteItem[]>
    toggle(questionId: string, packId: string): Promise<boolean>
  }
  note: {
    list(): Promise<NoteItem[]>
    save(questionId: string, packId: string, text: string): Promise<void>
  }
  stats: {
    overview(): Promise<Stats>
    recent(limit: number): Promise<RecentAttempt[]>
  }
  lexicon: {
    get(): Promise<Lexicon>
  }
  examWords: {
    get(): Promise<ExamWords>
  }
  /** 背单词 / 默写。exam 传 'all' 表示全部主题合并去重 */
  words: {
    queue(mode: DrillMode, exam: string, limit: number): Promise<DrillQueue>
    /** 闪卡自评，返回更新后的卡片 */
    grade(word: string, grade: DrillGrade): Promise<WordCard>
    /** 默写判分；对错都会记进统计，错词会回流到「错词」队列 */
    spell(word: string, input: string): Promise<SpellResult>
    star(word: string): Promise<boolean>
    reset(word?: string): Promise<void>
    stats(exam: string): Promise<DrillStats>
  }
  settings: {
    get(): Promise<Settings>
    save(next: Settings): Promise<void>
  }
}
