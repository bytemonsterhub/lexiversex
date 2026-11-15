<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { Level, SkillId, StationId, BatchPick, BatchResult } from '@shared/types'
import { LEVEL_ORDER, SKILL_LABEL } from '@shared/types'
import { PACK_STATIONS } from '@shared/stations'
import type { ParsedQuestion, ParseResult } from '@shared/import-parser'
import { buildPack, parseExamText, toPlainPack } from '@shared/import-parser'
import { guessMetaFromName } from '@shared/import-batch'
import { IMPORT_SAMPLE } from '@shared/import-sample'
import ImportQuestionRow from '@/components/ImportQuestionRow.vue'
import { useLibraryStore } from '@/stores/library'

const router = useRouter()
const library = useLibraryStore()

/** 一次性贴一套，还是丢一个文件夹进来——两条路径产出的东西是一样的 */
const mode = ref<'single' | 'batch'>('single')

const step = ref<'input' | 'review'>('input')
const raw = ref('')
const result = ref<ParseResult | null>(null)
const busy = ref(false)
const error = ref<string | null>(null)
const tipsOpen = ref(false)
const batchTipsOpen = ref(false)

const form = ref({
  title: '',
  subtitle: '',
  station: 'cet4' as StationId,
  level: 'B2' as Level,
  minutes: 30,
  skills: ['reading'] as SkillId[],
  keepMissing: false
})

/** 两侧合起来的全部题目，统计与保存都用它 */
const allQuestions = computed<ParsedQuestion[]>(() => {
  const r = result.value
  if (!r) return []
  return [...r.sections.flatMap((s) => s.questions), ...r.standalone]
})

const answeredCount = computed(() => allQuestions.value.filter((q) => q.answer).length)
const missingCount = computed(() => allQuestions.value.length - answeredCount.value)

const canSave = computed(
  () =>
    allQuestions.value.length > 0 &&
    form.value.title.trim().length > 0 &&
    (form.value.keepMissing || missingCount.value < allQuestions.value.length)
)

/** 从卷面抬头猜星港与技能，省得用户每样都自己点 */
function guessStation(text: string): StationId {
  if (/考研|研究生入学/.test(text)) return 'postgrad'
  if (/六级|CET-?6/i.test(text)) return 'cet6'
  if (/四级|CET-?4/i.test(text)) return 'cet4'
  return 'cet4'
}

function guessSkills(r: ParseResult): SkillId[] {
  const titles = r.sections.map((s) => String(s.title ?? '')).join(' ')
  const out: SkillId[] = []
  if (/Conversation|News\s*Report|Lecture|Talk|Recording/i.test(titles)) out.push('listening')
  if (out.length === 0 || r.stats.withOptions > 0) out.push('reading')
  return out
}

function applyParse(): void {
  error.value = null
  const text = raw.value.trim()
  if (text.length < 20) {
    error.value = '先把试卷文字粘贴进来（也可以点「填入示例」看看格式）'
    return
  }
  const r = parseExamText(text)
  result.value = r

  const head = r.title ?? ''
  form.value.title = head || '我的试卷'
  form.value.station = guessStation(head || text.slice(0, 400))
  form.value.skills = guessSkills(r)
  // 四六级 130 分钟，但只导入一部分时按题量折算更合理
  form.value.minutes = Math.max(5, Math.min(180, Math.round((r.stats.questions * 1.6 + 8) / 5) * 5))

  step.value = 'review'
}

async function pickFile(): Promise<void> {
  error.value = null
  try {
    const got = await window.api.importer.pickFile()
    if (!got) return
    raw.value = got.text
    applyParse()
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err)
  }
}

function fillSample(): void {
  raw.value = IMPORT_SAMPLE
  error.value = null
}

function backToInput(): void {
  step.value = 'input'
  error.value = null
}

function removeQuestion(q: ParsedQuestion): void {
  const r = result.value
  if (!r) return
  for (const s of r.sections) {
    const i = s.questions.indexOf(q)
    if (i >= 0) {
      s.questions.splice(i, 1)
      return
    }
  }
  const j = r.standalone.indexOf(q)
  if (j >= 0) r.standalone.splice(j, 1)
}

function toggleSkill(id: SkillId): void {
  const cur = form.value.skills
  form.value.skills = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
  if (form.value.skills.length === 0) form.value.skills = [id]
}

const SKILLS: SkillId[] = ['vocab', 'grammar', 'listening', 'reading', 'writing', 'translation']

async function save(andStart: boolean): Promise<void> {
  if (!result.value || !canSave.value) return
  busy.value = true
  error.value = null
  try {
    const { pack, warnings } = buildPack(result.value, {
      title: form.value.title.trim(),
      subtitle: form.value.subtitle.trim() || undefined,
      station: form.value.station,
      level: form.value.level,
      estimatedMinutes: form.value.minutes,
      skills: form.value.skills,
      dropUnanswered: !form.value.keepMissing
    })
    if (pack.questions.length === 0) {
      error.value = warnings.join('；') || '没有可保存的题目'
      return
    }
    const res = await window.api.importer.save(toPlainPack(pack))
    if (!res.ok) {
      error.value = res.error ?? '保存失败'
      return
    }
    await library.load(true)
    if (andStart && res.packId) router.push(`/practice/${res.packId}`)
    else router.push('/library')
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err)
  } finally {
    busy.value = false
  }
}

// ---- 批量导入 ---------------------------------------------------------------

const pick = ref<BatchPick | null>(null)
const batchResult = ref<BatchResult | null>(null)
const batchBusy = ref(false)
const batchForm = ref({
  station: 'cet4' as StationId,
  level: 'B1' as Level,
  dropUnanswered: true
})

/** 文件名里能看出什么，先亮给用户：判错的星港还能在库里改，但得让他看见 */
const pickRows = computed(() =>
  (pick.value?.files ?? []).map((f) => {
    const meta = guessMetaFromName(f.name)
    const when = [meta.year ? `${meta.year}年` : '', meta.month ? `${meta.month}月` : ''].join('')
    return { name: f.name, when, station: meta.station, size: f.size }
  })
)

function stationLabel(id?: StationId): string {
  if (!id) return '按正文判断'
  return PACK_STATIONS.find((s) => s.id === id)?.name ?? '按正文判断'
}

function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

async function pickBatch(kind: 'files' | 'folder'): Promise<void> {
  error.value = null
  batchResult.value = null
  try {
    const got = kind === 'files' ? await window.api.importer.pickFiles() : await window.api.importer.pickFolder()
    if (!got) return
    pick.value = got
    if (got.files.length === 0) {
      error.value = '这个位置没有找到能导入的文件（支持 txt / md / csv / html）'
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err)
  }
}

async function runBatch(): Promise<void> {
  const p = pick.value
  if (!p || p.files.length === 0) return
  batchBusy.value = true
  error.value = null
  try {
    const res = await window.api.importer.importBatch(p.token, { ...batchForm.value })
    batchResult.value = res
    if (res.saved > 0) await library.load(true)
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err)
  } finally {
    batchBusy.value = false
  }
}

function resetBatch(): void {
  pick.value = null
  batchResult.value = null
  error.value = null
}

const failedRows = computed(() => (batchResult.value?.items ?? []).filter((i) => !i.ok))
const okRows = computed(() => (batchResult.value?.items ?? []).filter((i) => i.ok))

function bodyPreview(lines: string[]): string {
  const text = lines.join(' ').replace(/\s+/g, ' ')
  return text.length > 108 ? `${text.slice(0, 108)}…` : text
}
</script>

<template>
  <div class="import">
    <header class="head">
      <div>
        <h1>导入材料</h1>
        <p class="sub">
          贴一套，或者直接丢一个文件夹进来 —— 软件把它变成可以做的卷子。
          <b>内容只存你这台机器</b>，不上传、不随软件分发。
        </p>
      </div>
      <button class="ghost" @click="router.push('/library')">
        <svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
        返回训练库
      </button>
    </header>

    <div class="modes">
      <button class="mode" :class="{ on: mode === 'single' }" @click="mode = 'single'">
        <b>粘贴一套</b>
        <span>零散几张卷子，粘进来校对后保存</span>
      </button>
      <button class="mode" :class="{ on: mode === 'batch' }" @click="mode = 'batch'">
        <b>批量导入</b>
        <span>一个文件夹几十上百套，一次全收进来</span>
      </button>
    </div>

    <ol v-if="mode === 'single'" class="steps">
      <li :class="{ on: step === 'input', done: step === 'review' }"><i>1</i>粘贴文本</li>
      <li :class="{ on: step === 'review' }"><i>2</i>校对并保存</li>
    </ol>

    <!-- ---------- 第一步 ---------- -->
    <template v-if="mode === 'single' && step === 'input'">
      <section class="panel">
        <textarea
          v-model="raw"
          class="paste"
          spellcheck="false"
          placeholder="把试卷文字粘贴到这里。&#10;&#10;从 PDF 或 Word 里 Ctrl+A、Ctrl+C 直接复制就行，页码和页眉会自动忽略。&#10;听力题、阅读题带选项的那种最好用 —— 每道题以「1.」「2.」开头，选项以「A)」「B.」开头。"
        />
        <div class="input-foot">
          <span class="count">{{ raw.length }} 字</span>
          <button class="ghost" @click="pickFile">
            <svg viewBox="0 0 24 24"><path d="M4 7V5h6l2 2h8v12H4z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" /></svg>
            从文件读取
          </button>
          <button class="ghost" @click="fillSample">填入示例</button>
          <button class="primary" @click="applyParse">开始解析</button>
        </div>
      </section>

      <section class="tips" :class="{ open: tipsOpen }">
        <button class="tips-head" @click="tipsOpen = !tipsOpen">
          <svg class="chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
          什么样的文本能被准确认出来
        </button>
        <ul v-if="tipsOpen" class="tips-body">
          <li><b>题号</b>：<code>1.</code> <code>1、</code> <code>(1)</code> <code>[1]</code> 都行，题号要从小到大。</li>
          <li><b>选项</b>：<code>A)</code> <code>A.</code> <code>A、</code> 都行；四个选项挤在一行也能切开。</li>
          <li><b>答案</b>：认这三种 —— 文末的 <code>1-5 BACDA</code> 区间、<code>1. A</code> 逐条、行内 <code>【答案】A</code>。</li>
          <li><b>材料</b>：<code>Passage One</code>、<code>Text 1</code>、<code>News Report</code>、<code>Conversation</code> 会自动切成一篇篇材料，题目挂到对应的那篇上。</li>
          <li><b>会被自动扔掉</b>：页码、<code>第 3 页</code> 页眉、<code>Directions</code> 说明段、<code>Questions 1 to 3 are based on…</code> 提示句。</li>
          <li><b>认不出来的</b>：选词填空（15 个词的词库、挖空位置只在原卷排版里）、作文题、图片题。这些建议单独手工录入，或先只导其余题型。</li>
        </ul>
      </section>

      <p v-if="error" class="err">{{ error }}</p>
    </template>

    <!-- ---------- 第二步 ---------- -->
    <div v-else-if="mode === 'single'" class="review">
      <div class="col-main">
        <div class="statbar">
          <span><b>{{ result?.sections.length ?? 0 }}</b> 段材料</span>
          <span><b>{{ allQuestions.length }}</b> 道题</span>
          <span :class="{ warn: missingCount > 0 }"><b>{{ answeredCount }}</b> 题有答案</span>
          <span v-if="missingCount > 0" class="warn"><b>{{ missingCount }}</b> 题缺答案</span>
        </div>

        <ul v-if="result && result.warnings.length > 0" class="warns">
          <li v-for="(w, i) in result.warnings" :key="i">{{ w }}</li>
        </ul>

        <section v-for="(sec, si) in result?.sections ?? []" :key="si" class="mat">
          <div class="mat-head">
            <span class="mat-idx">材料 {{ si + 1 }}</span>
            <span class="mat-title">{{ sec.title || '正文' }}</span>
            <span class="mat-count">{{ sec.questions.length }} 题 · {{ sec.lines.length }} 段</span>
          </div>
          <p class="mat-body">{{ bodyPreview(sec.lines) }}</p>

          <div class="qs">
            <ImportQuestionRow
              v-for="q in sec.questions"
              :key="q.number"
              :question="q"
              @remove="removeQuestion(q)"
            />
            <p v-if="sec.questions.length === 0" class="no-q">这段材料下的题都被删掉了，保存时会一并去掉</p>
          </div>
        </section>

        <section v-if="result && result.standalone.length > 0" class="mat">
          <div class="mat-head">
            <span class="mat-idx">独立题</span>
            <span class="mat-title">没有配套材料的题目</span>
            <span class="mat-count">{{ result.standalone.length }} 题</span>
          </div>
          <div class="qs">
            <ImportQuestionRow
              v-for="q in result.standalone"
              :key="q.number"
              :question="q"
              @remove="removeQuestion(q)"
            />
          </div>
        </section>

        <div v-if="allQuestions.length === 0" class="empty">
          <svg viewBox="0 0 24 24"><path d="M12 8v5M12 16.5v.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.5" /></svg>
          <p>没认出任何题目</p>
          <span>检查一下题号是不是「1.」「2.」这种形式，或者点「填入示例」看看能认出来的格式长什么样。</span>
          <button class="ghost" @click="backToInput">重新粘贴</button>
        </div>
      </div>

      <aside class="col-side">
        <div class="side-card">
          <h2>卷子信息</h2>

          <label class="field">
            <span>试卷名</span>
            <input v-model="form.title" class="inp" placeholder="如 2024年6月四级试卷（第一套）" />
          </label>

          <label class="field">
            <span>副标题<em>可选</em></span>
            <input v-model="form.subtitle" class="inp" placeholder="如 第一套 / 阅读专项" />
          </label>

          <div class="field">
            <span>归到哪个星港</span>
            <div class="chips">
              <button
                v-for="s in PACK_STATIONS"
                :key="s.id"
                class="chip"
                :class="{ on: form.station === s.id }"
                :style="{ '--c': s.color }"
                @click="form.station = s.id"
              >
                <span class="dot" />{{ s.name }}
              </button>
            </div>
          </div>

          <div class="field">
            <span>难度</span>
            <div class="chips">
              <button
                v-for="l in LEVEL_ORDER"
                :key="l"
                class="chip mono"
                :class="{ on: form.level === l }"
                @click="form.level = l"
              >
                {{ l }}
              </button>
            </div>
          </div>

          <div class="field">
            <span>练什么能力</span>
            <div class="chips">
              <button
                v-for="id in SKILLS"
                :key="id"
                class="chip"
                :class="{ on: form.skills.includes(id) }"
                @click="toggleSkill(id)"
              >
                {{ SKILL_LABEL[id] }}
              </button>
            </div>
          </div>

          <label class="field">
            <span>建议用时</span>
            <div class="minutes">
              <input v-model.number="form.minutes" class="inp mono" type="number" min="1" max="300" />
              <em>分钟</em>
            </div>
          </label>

          <label v-if="missingCount > 0" class="check">
            <input v-model="form.keepMissing" type="checkbox" />
            <span>保留 {{ missingCount }} 道缺答案的题（按主观题存，不参与自动判分）</span>
          </label>

          <p v-if="error" class="err">{{ error }}</p>

          <div class="actions">
            <button class="primary block" :disabled="!canSave || busy" @click="save(true)">
              {{ busy ? '保存中…' : '保存并开始练习' }}
            </button>
            <button class="ghost block" :disabled="!canSave || busy" @click="save(false)">只保存</button>
          </div>

          <p class="foot-note">
            保存在本机 <code>data/content/</code> 下，可以在训练库卡片上右键删除。
          </p>
        </div>
      </aside>
    </div>
    <!-- ---------- 批量导入 ---------- -->
    <div v-else class="batch">
      <!-- 还没选文件 -->
      <template v-if="!pick">
        <div class="pick-grid">
          <button class="pick-card" @click="pickBatch('folder')">
            <svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" /></svg>
            <b>选一个文件夹</b>
            <span>整个文件夹递归扫描，txt / md / csv / html 都能吃，一个文件算一套卷子</span>
          </button>
          <button class="pick-card" @click="pickBatch('files')">
            <svg viewBox="0 0 24 24"><path d="M8 3h6l4 4v14H8z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" /><path d="M14 3v4h4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" /><path d="M4 7v14h5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" /></svg>
            <b>挑几个文件</b>
            <span>只导入你选中的那几个，适合先试水</span>
          </button>
        </div>

        <section class="tips" :class="{ open: batchTipsOpen }">
          <button class="tips-head" @click="batchTipsOpen = !batchTipsOpen">
            <svg class="chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
            文件名怎么写才不会乱
          </button>
          <ul v-if="batchTipsOpen" class="tips-body">
            <li><b>年份月份</b>：<code>2024-12</code> <code>2024年12月</code> <code>2019.06</code> 都能认出来，会写进副标题。</li>
            <li><b>星港</b>：名里有 <code>四级</code>/<code>CET4</code>、<code>六级</code>/<code>CET6</code>、<code>考研</code> 就自动归类；没写就看正文开头，再没有就用下面选的兜底。</li>
            <li><b>第几套</b>：<code>第一套</code>、<code>套2</code>、<code>set3</code>、末尾 <code>_A</code> 会认成序号。</li>
            <li><b>网页另存</b>：<code>.html</code> 文件会先转成纯文本再解析，导航和脚本自动去掉。</li>
            <li><b>卷名</b>：文件名就是卷名，保存后可以在训练库里改。</li>
          </ul>
        </section>

        <p v-if="error" class="err">{{ error }}</p>
      </template>

      <!-- 选好了，确认后导入 -->
      <template v-else-if="!batchResult">
        <div class="statbar">
          <span><b>{{ pick.files.length }}</b> 个文件待导入</span>
          <span v-if="pick.skipped > 0" class="warn"><b>{{ pick.skipped }}</b> 个被跳过</span>
        </div>

        <section class="batch-opt">
          <div class="field">
            <span>文件名和正文都看不出来时，归到哪个星港</span>
            <div class="chips">
              <button
                v-for="s in PACK_STATIONS"
                :key="s.id"
                class="chip"
                :class="{ on: batchForm.station === s.id }"
                :style="{ '--c': s.color }"
                @click="batchForm.station = s.id"
              >
                <span class="dot" />{{ s.name }}
              </button>
            </div>
          </div>

          <div class="field">
            <span>难度</span>
            <div class="chips">
              <button
                v-for="l in LEVEL_ORDER"
                :key="l"
                class="chip mono"
                :class="{ on: batchForm.level === l }"
                @click="batchForm.level = l"
              >
                {{ l }}
              </button>
            </div>
          </div>

          <label class="check">
            <input v-model="batchForm.dropUnanswered" type="checkbox" />
            <span>跳过缺答案的题（不勾就存成主观题，不参与自动判分）</span>
          </label>
        </section>

        <ul class="pick-list">
          <li v-for="row in pickRows" :key="row.name">
            <span class="fname">{{ row.name }}</span>
            <span v-if="row.when" class="fwhen">{{ row.when }}</span>
            <span class="fstation" :class="{ auto: !row.station }">{{ stationLabel(row.station) }}</span>
            <span class="fsize">{{ sizeLabel(row.size) }}</span>
          </li>
        </ul>

        <p v-if="error" class="err">{{ error }}</p>

        <div class="batch-actions">
          <button class="primary" :disabled="batchBusy" @click="runBatch">
            {{ batchBusy ? '正在解析并写入…' : `开始导入 ${pick.files.length} 套` }}
          </button>
          <button class="ghost" :disabled="batchBusy" @click="resetBatch">重新选择</button>
        </div>
      </template>

      <!-- 结果 -->
      <template v-else>
        <div class="statbar">
          <span><b>{{ batchResult.saved }}</b> 套导入成功</span>
          <span v-if="batchResult.failed > 0" class="warn"><b>{{ batchResult.failed }}</b> 套没成</span>
          <span><b>{{ batchResult.total }}</b> 个文件</span>
        </div>

        <ul v-if="batchResult.notes.length > 0" class="warns">
          <li v-for="(n, i) in batchResult.notes" :key="i">{{ n }}</li>
        </ul>

        <section v-if="failedRows.length > 0" class="result-block">
          <h3 class="rb-head bad">没导入成功的（{{ failedRows.length }}）</h3>
          <ul class="result-list">
            <li v-for="row in failedRows" :key="row.name">
              <span class="fname">{{ row.name }}</span>
              <span class="why">{{ row.error }}</span>
            </li>
          </ul>
        </section>

        <section v-if="okRows.length > 0" class="result-block">
          <h3 class="rb-head good">已导入的（{{ okRows.length }}）</h3>
          <ul class="result-list">
            <li v-for="row in okRows" :key="row.packId">
              <span class="fname">{{ row.title }}</span>
              <span class="meta">{{ row.questions }} 题</span>
              <span v-if="row.skipped" class="meta amber">{{ row.skipped }} 题缺答案被跳过</span>
            </li>
          </ul>
        </section>

        <div class="batch-actions">
          <button class="primary" @click="router.push('/library')">去训练库看看</button>
          <button class="ghost" @click="resetBatch">再导一批</button>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped lang="scss">
.import {
  max-width: 1180px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding-bottom: 40px;
}

.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;

  h1 {
    font-size: 27px;
    margin-bottom: 5px;
  }
}

.sub {
  font-size: 12.5px;
  color: var(--text-2);
  line-height: 1.6;

  b {
    color: var(--text-1);
  }
}

.ghost {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 13px;
  font-size: 12px;
  color: var(--text-2);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--bg-1);
  @include pressable;

  svg {
    width: 14px;
    height: 14px;
  }

  &:hover {
    color: var(--text-1);
    border-color: var(--line-strong);
  }

  &:disabled {
    opacity: 0.55;
    cursor: default;
  }
}

.primary {
  padding: 8px 18px;
  font-size: 12.5px;
  font-weight: 600;
  color: #fff;
  background: var(--accent);
  border-radius: var(--radius-sm);
  @include pressable;
  @include focus-ring;

  &:hover {
    background: var(--accent-deep);
  }

  &:disabled {
    opacity: 0.45;
    cursor: default;
    background: var(--accent);
  }
}

.block {
  width: 100%;
  justify-content: center;
  padding: 10px 14px;
}

// ---- 步骤条 ----
.steps {
  display: flex;
  align-items: center;
  gap: 8px;
  list-style: none;
  padding: 0;
  margin: 0;
  font-size: 12px;

  li {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 5px 12px 5px 6px;
    border-radius: 999px;
    color: var(--text-3);
    background: var(--bg-1);
    border: 1px solid var(--line);

    i {
      display: grid;
      place-items: center;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      font-family: var(--font-mono);
      font-size: 10px;
      font-style: normal;
      background: var(--bg-3);
      color: var(--text-3);
    }

    &.on {
      color: var(--text-1);
      border-color: var(--accent-line);
      background: var(--accent-soft);

      i {
        background: var(--accent);
        color: #fff;
      }
    }

    &.done {
      color: var(--good);
      border-color: var(--good-soft);

      i {
        background: var(--good-soft);
        color: var(--good);
      }
    }

    & + li::before {
      content: '';
      width: 14px;
      height: 1px;
      background: var(--line);
      margin-left: -8px;
      margin-right: 4px;
    }
  }
}

// ---- 粘贴区 ----
.panel {
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  overflow: hidden;
}

.paste {
  width: 100%;
  min-height: 300px;
  padding: 18px 20px;
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--text-1);
  background: var(--bg-inset);
  border: none;
  outline: none;
  resize: vertical;

  &::placeholder {
    color: var(--text-3);
    font-family: var(--font-sans);
    line-height: 1.9;
  }
}

.input-foot {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 11px 14px;
  border-top: 1px solid var(--line);
  background: var(--bg-1);
}

.count {
  margin-right: auto;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-3);
}

// ---- 格式说明 ----
.tips {
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;

  &.open .chev {
    transform: rotate(90deg);
  }
}

.tips-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 12px 16px;
  font-size: 12.5px;
  color: var(--text-2);
  text-align: left;

  .chev {
    width: 13px;
    height: 13px;
    transition: transform var(--dur-fast) var(--ease-out);
  }

  &:hover {
    color: var(--text-1);
  }
}

.tips-body {
  margin: 0;
  padding: 2px 18px 16px 37px;
  font-size: 12px;
  line-height: 2;
  color: var(--text-2);

  b {
    color: var(--text-1);
  }

  code {
    padding: 1px 5px;
    font-family: var(--font-mono);
    font-size: 11px;
    background: var(--bg-3);
    border-radius: var(--radius-xs);
    color: var(--amber);
  }
}

// ---- 校对区 ----
.review {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 318px;
  gap: 16px;
  align-items: start;

  @include respond(narrow) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.col-main {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.statbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 20px;
  padding: 11px 16px;
  font-size: 12px;
  color: var(--text-2);
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);

  b {
    font-family: var(--font-mono);
    color: var(--text-1);
    margin-right: 4px;
  }

  // 只靠 gap 在窄屏换行时容易糊成一片，加个分隔点锚定每一项
  span + span::before {
    content: '·';
    margin-right: 14px;
    color: var(--text-3);
  }

  .warn b {
    color: var(--amber);
  }
}

.warns {
  list-style: none;
  margin: 0;
  padding: 11px 16px 11px 32px;
  font-size: 11.5px;
  line-height: 1.85;
  color: var(--amber);
  background: var(--amber-soft);
  border: 1px solid var(--amber-line);
  border-radius: var(--radius-md);

  li {
    position: relative;

    &::before {
      content: '·';
      position: absolute;
      left: -12px;
    }
  }
}

.mat {
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.mat-head {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 15px;
  border-bottom: 1px solid var(--line);
  background: var(--bg-2);
}

.mat-idx {
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.08em;
  padding: 2px 7px;
  border-radius: var(--radius-xs);
  color: var(--accent);
  background: var(--accent-soft);
}

.mat-title {
  font-size: 12.5px;
  color: var(--text-1);
  @include ellipsis(1);
}

.mat-count {
  margin-left: auto;
  font-size: 10.5px;
  color: var(--text-3);
  flex: none;
}

.mat-body {
  margin: 0;
  padding: 11px 15px;
  font-size: 11.5px;
  line-height: 1.75;
  color: var(--text-3);
  border-bottom: 1px dashed var(--line);
}

.qs {
  display: flex;
  flex-direction: column;
}

.no-q {
  margin: 0;
  padding: 12px 15px;
  font-size: 11.5px;
  color: var(--text-3);
}

// ---- 右侧配置 ----
.col-side {
  position: sticky;
  top: 0;
}

.side-card {
  display: flex;
  flex-direction: column;
  gap: 13px;
  padding: 17px 16px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);

  h2 {
    font-size: 13px;
    color: var(--text-1);
  }
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;

  > span {
    font-size: 11px;
    color: var(--text-3);
    display: flex;
    align-items: center;
    gap: 5px;

    em {
      font-style: normal;
      font-size: 9.5px;
      padding: 0 4px;
      border-radius: 3px;
      background: var(--bg-3);
      color: var(--text-3);
    }
  }
}

.inp {
  width: 100%;
  padding: 7px 10px;
  font-size: 12px;
  color: var(--text-1);
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  @include focus-ring;

  &::placeholder {
    color: var(--text-3);
  }
}

.minutes {
  display: flex;
  align-items: center;
  gap: 7px;

  .inp {
    width: 78px;
  }

  em {
    font-style: normal;
    font-size: 11.5px;
    color: var(--text-3);
  }
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  padding: 3.5px 9px;
  border-radius: 999px;
  color: var(--text-2);
  background: var(--bg-2);
  border: 1px solid transparent;
  @include pressable;

  .dot {
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: var(--c, var(--accent));
  }

  &:hover {
    color: var(--text-1);
    background: var(--bg-3);
  }

  &.on {
    color: var(--accent);
    background: var(--accent-soft);
    border-color: var(--accent-line);
  }

  &.mono {
    font-family: var(--font-mono);
    font-size: 10px;
  }
}

.check {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  font-size: 11px;
  line-height: 1.55;
  color: var(--amber);

  input {
    margin-top: 2px;
    accent-color: var(--amber);
  }
}

.actions {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-top: 2px;
}

.err {
  margin: 0;
  padding: 8px 11px;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--bad);
  background: var(--bad-soft);
  border: 1px solid var(--bad-line);
  border-radius: var(--radius-sm);
}

.foot-note {
  margin: 0;
  font-size: 10.5px;
  line-height: 1.7;
  color: var(--text-3);

  code {
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--text-2);
  }
}

.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 9px;
  padding: 50px 24px;
  text-align: center;
  color: var(--text-3);
  border: 1px dashed var(--line);
  border-radius: var(--radius-lg);

  svg {
    width: 28px;
    height: 28px;
    opacity: 0.5;
  }

  p {
    font-size: 13px;
    color: var(--text-2);
    margin: 0;
  }

  span {
    font-size: 11.5px;
    line-height: 1.7;
    max-width: 380px;
  }
}
// ---- 模式切换 ----
.modes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  @include respond(narrow) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.mode {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 15px;
  text-align: left;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  @include pressable;

  b {
    font-size: 13px;
    color: var(--text-1);
    font-weight: 600;
  }

  span {
    font-size: 11.5px;
    line-height: 1.55;
    color: var(--text-3);
  }

  &:hover {
    border-color: var(--line-strong);
  }

  &.on {
    border-color: var(--accent-line);
    background: var(--accent-soft);

    b {
      color: var(--accent);
    }
  }
}

// ---- 批量导入 ----
.batch {
  display: flex;
  flex-direction: column;
  gap: 13px;
}

.pick-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;

  @include respond(narrow) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.pick-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
  padding: 26px 22px;
  text-align: left;
  background: var(--bg-1);
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-lg);
  @include pressable;

  svg {
    width: 26px;
    height: 26px;
    color: var(--accent);
    opacity: 0.85;
  }

  b {
    font-size: 14px;
    color: var(--text-1);
  }

  span {
    font-size: 11.5px;
    line-height: 1.65;
    color: var(--text-3);
    max-width: 330px;
  }

  &:hover {
    border-color: var(--accent-line);
    background: var(--accent-soft);

    svg {
      opacity: 1;
    }
  }
}

.batch-opt {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 15px 16px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}

.pick-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 340px;
  overflow-y: auto;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);

  li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 14px;
    font-size: 11.5px;

    & + li {
      border-top: 1px solid var(--line);
    }
  }
}

.fname {
  flex: 1;
  min-width: 0;
  color: var(--text-1);
  @include ellipsis(1);
}

.fwhen {
  flex: none;
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--text-3);
}

.fstation {
  flex: none;
  font-size: 10.5px;
  padding: 1px 7px;
  border-radius: 999px;
  color: var(--accent);
  background: var(--accent-soft);

  &.auto {
    color: var(--text-3);
    background: var(--bg-3);
  }
}

.fsize {
  flex: none;
  width: 54px;
  text-align: right;
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-3);
}

.batch-actions {
  display: flex;
  align-items: center;
  gap: 9px;
}

.result-block {
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.rb-head {
  margin: 0;
  padding: 10px 15px;
  font-size: 12px;
  font-weight: 600;
  border-bottom: 1px solid var(--line);

  &.good {
    color: var(--good);
    background: var(--good-soft);
  }

  &.bad {
    color: var(--bad);
    background: var(--bad-soft);
  }
}

.result-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 320px;
  overflow-y: auto;

  li {
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding: 8px 15px;
    font-size: 11.5px;

    & + li {
      border-top: 1px solid var(--line);
    }
  }
}

.why {
  flex: none;
  max-width: 55%;
  font-size: 11px;
  line-height: 1.5;
  color: var(--bad);
}

.meta {
  flex: none;
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--text-3);

  &.amber {
    color: var(--amber);
  }
}

</style>
