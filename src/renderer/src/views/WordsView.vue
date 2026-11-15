<script setup lang="ts">
/**
 * 背词：闪卡与默写。
 *
 * 两种模式共用主进程里的同一份学习进度 —— 「认得」和「写得出」本来就是
 * 同一件事的两面：闪卡里自评认识的词，默写时照样可能拼错。分两套进度只会
 * 让「到底掌握没掌握」变成两个互相矛盾的答案。
 *
 * 排期算法（间隔重复、判分）都在 shared/word-drill.ts 与主进程里，
 * 这里只管交互：翻卡、自评、输入、反馈。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { DrillCard, DrillGrade, DrillMode, DrillQueue, DrillStats, ExamWords, SpellResult } from '@shared/types'
import { cefrBand, diffChars } from '@shared/word-drill'
import type { CharDiff } from '@shared/word-drill'
import { useSpeech } from '@/composables/useSpeech'

const { speak, speaking } = useSpeech()

type Panel = 'flip' | 'spell'

/** 一组多少张：够练十几分钟，又不至于一次排太多做不完 */
const BATCH = 20

const panel = ref<Panel>('flip')
const examKey = ref('all')
const pick = ref<DrillMode>('due')

const examData = ref<ExamWords>({ lists: [], meta: {} })
const cards = ref<DrillCard[]>([])
const idx = ref(0)
const stats = ref<DrillStats | null>(null)
const remaining = ref(0)
const loading = ref(true)

const flipped = ref(false)
const typed = ref('')
const result = ref<SpellResult | null>(null)
const diff = ref<CharDiff[]>([])
const inputEl = ref<HTMLInputElement | null>(null)

/** 这一组做完的即时战果，和持久化统计分开：清屏重来不该改历史 */
const session = ref({ done: 0, known: 0 })

const current = computed(() => cards.value[idx.value] ?? null)
const finished = computed(() => !loading.value && cards.value.length > 0 && idx.value >= cards.value.length)
const empty = computed(() => !loading.value && cards.value.length === 0)
const running = computed(() => !loading.value && current.value !== null && !finished.value)

const defLines = computed(() => splitDef(current.value?.def))
const progress = computed(() => (cards.value.length ? (idx.value / cards.value.length) * 100 : 0))
const newCount = computed(() => (stats.value ? Math.max(0, stats.value.total - stats.value.learned) : 0))
const accuracy = computed(() =>
  session.value.done ? Math.round((session.value.known / session.value.done) * 100) : 0
)

const PICK_LABELS: Record<DrillMode, string> = {
  due: '到期复习',
  new: '新词',
  hard: '错词',
  all: '全部'
}

/** v-for 用的顺序数组，模板里不方便写类型断言 */
const PICK_ORDER: DrillMode[] = ['due', 'new', 'hard', 'all']

/** 默写区左上角的角标，跟着队列来源变 */
const lateLabel = computed(() =>
  pick.value === 'hard' ? '错词重写' : pick.value === 'due' ? '到期复习' : '默写'
)

function splitDef(def?: string): string[] {
  if (!def) return []
  // 站点原文用「；」分段，个别条目还用竖线把词性和释义隔开，一起拆掉更干净
  return def
    .split(/[；;|]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function applyQueue(q: DrillQueue): void {
  cards.value = q.cards
  idx.value = 0
  stats.value = q.stats
  remaining.value = q.remaining
  resetCard()
}

function resetCard(): void {
  flipped.value = false
  typed.value = ''
  result.value = null
  diff.value = []
  if (panel.value === 'spell') nextTick(() => inputEl.value?.focus())
}

async function load(): Promise<void> {
  loading.value = true
  try {
    let q = await window.api.words.queue(pick.value, examKey.value, BATCH)
    // 到期队列空了就直接给新词：一进来就空屏，用户不知道该点哪儿
    if (q.cards.length === 0 && pick.value === 'due') {
      pick.value = 'new'
      q = await window.api.words.queue('new', examKey.value, BATCH)
    }
    applyQueue(q)
  } catch {
    applyQueue({ cards: [], stats: emptyStats(), remaining: 0 })
  } finally {
    loading.value = false
  }
}

function emptyStats(): DrillStats {
  return { total: 0, learned: 0, mastered: 0, due: 0, trouble: 0, todayReviewed: 0, todayKnown: 0 }
}

function restart(): void {
  session.value = { done: 0, known: 0 }
  void load()
}

function setPanel(p: Panel): void {
  if (panel.value === p) return
  panel.value = p
  session.value = { done: 0, known: 0 }
  resetCard()
}

function chooseExam(k: string): void {
  if (examKey.value === k) return
  examKey.value = k
  session.value = { done: 0, known: 0 }
  void load()
}

function choosePick(m: DrillMode): void {
  if (pick.value === m) return
  pick.value = m
  session.value = { done: 0, known: 0 }
  void load()
}

function flip(): void {
  if (panel.value !== 'flip' || !current.value) return
  flipped.value = true
}

function advance(): void {
  idx.value += 1
  resetCard()
  // 一组做完后顺手刷新统计：到期数、错词数都要跟着动
  if (idx.value >= cards.value.length) void refreshStats()
}

async function refreshStats(): Promise<void> {
  try {
    stats.value = await window.api.words.stats(examKey.value)
  } catch {
    /* 统计刷新失败不影响这一组的结果展示 */
  }
}

/** 闪卡自评。没翻面就不许评分 —— 那等于在猜 */
async function rate(g: DrillGrade): Promise<void> {
  const c = current.value
  if (!c || !flipped.value) return
  try {
    await window.api.words.grade(c.word, g)
  } catch {
    /* 落盘失败也让流程继续，别把用户卡在卡片里 */
  }
  session.value.done += 1
  if (g === 'good') session.value.known += 1
  advance()
}

async function submit(): Promise<void> {
  const c = current.value
  if (!c || result.value) return
  if (!typed.value.trim()) return
  const r = await window.api.words.spell(c.word, typed.value)
  result.value = r
  diff.value = diffChars(r.answer, typed.value)
  session.value.done += 1
  if (r.ok) session.value.known += 1
}

function next(): void {
  if (!result.value) {
    void submit()
    return
  }
  advance()
}

/**
 * 想不起来：直接看答案。
 *
 * 用空输入走一次判分，语义上就是「这个词没写出来」，会正常记一次遗忘并
 * 打回复习队列 —— 比单独开一个「跳过」状态更省事，也不会漏掉统计。
 */
async function reveal(): Promise<void> {
  const c = current.value
  if (!c || result.value) return
  const r = await window.api.words.spell(c.word, '')
  result.value = r
  diff.value = []
  session.value.done += 1
}

/** 键盘是这类练习的主路径：手不需要离开桌面 */
function onKey(e: KeyboardEvent): void {
  if (!running.value) return

  if (panel.value === 'flip') {
    if (e.code === 'Space') {
      e.preventDefault()
      if (!flipped.value) flip()
      return
    }
    if (flipped.value && (e.key === '1' || e.key === '2' || e.key === '3')) {
      e.preventDefault()
      const list: DrillGrade[] = ['again', 'hard', 'good']
      const g = list[Number(e.key) - 1]
      if (g) void rate(g)
    }
    return
  }

  if (e.key === 'Enter') {
    e.preventDefault()
    next()
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKey)
  try {
    examData.value = await window.api.examWords.get()
  } catch {
    /* 词库读不到时至少还能用默认的「全部」继续 */
  }
  await load()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div class="drill">
    <header class="head">
      <div>
        <h1>背词 <em>DRILL</em></h1>
        <p class="sub">
          闪卡看词记义，默写看义写词。两边共用一份进度，到期会自己排回来。
        </p>
      </div>
      <div class="tabs">
        <button :class="{ on: panel === 'flip' }" @click="setPanel('flip')">闪卡</button>
        <button :class="{ on: panel === 'spell' }" @click="setPanel('spell')">默写</button>
      </div>
    </header>

    <div class="bar">
      <div class="chips">
        <button class="chip" :class="{ on: examKey === 'all' }" @click="chooseExam('all')">全部主题</button>
        <button
          v-for="l in examData.lists"
          :key="l.exam"
          class="chip"
          :class="{ on: examKey === l.exam }"
          @click="chooseExam(l.exam)"
        >
          {{ l.name }}
        </button>
      </div>
      <div class="chips picks">
        <button
          v-for="m in PICK_ORDER"
          :key="m"
          class="chip"
          :class="{ on: pick === m }"
          @click="choosePick(m)"
        >
          {{ PICK_LABELS[m] }}
          <em v-if="stats">
            {{ m === 'due' ? stats.due : m === 'new' ? newCount : m === 'hard' ? stats.trouble : stats.total }}
          </em>
        </button>
      </div>
    </div>

    <div v-if="running" class="meter">
      <div class="track"><i :style="{ width: `${progress}%` }" /></div>
      <span>{{ idx + 1 }} / {{ cards.length }}</span>
      <span v-if="remaining" class="rest">本组之外还有 {{ remaining }} 个</span>
    </div>

    <div v-if="loading" class="empty">正在取词…</div>

    <div v-else-if="empty" class="empty">
      <p v-if="pick === 'due'">这一轮没有到期要复习的词，去「新词」里学一批。</p>
      <p v-else-if="pick === 'hard'">还没有错词。默写错的词会自己掉进这里。</p>
      <p v-else-if="pick === 'new'">这个范围里的词都学过了，换个词库或去「全部」复习。</p>
      <p v-else>这个词库还没有词条。</p>
      <p class="tip">词卡进度存在数据目录的 <code>user/words.json</code>。</p>
    </div>

    <div v-else-if="finished" class="finish">
      <div class="ring">
        <b>{{ accuracy }}<em>%</em></b>
        <span>本组正确率</span>
      </div>
      <div class="tally">
        <div><b>{{ session.done }}</b><span>做过的词</span></div>
        <div><b>{{ session.known }}</b><span>认得出</span></div>
        <div><b>{{ stats?.todayReviewed ?? 0 }}</b><span>今日累计</span></div>
      </div>
      <div class="acts">
        <button class="primary" @click="restart">再来一组</button>
        <button class="ghost" @click="setPanel(panel === 'flip' ? 'spell' : 'flip')">
          换成{{ panel === 'flip' ? '默写' : '闪卡' }}
        </button>
      </div>
    </div>

    <template v-else-if="current">
      <!-- 闪卡 -->
      <div v-if="panel === 'flip'" class="flip-area">
        <div class="stage" :class="{ flipped }" @click="flip">
          <div class="face front">
            <span class="cefr" :class="cefrBand(current.cefr)">{{ current.cefr }}</span>
            <div class="word-main">
              <h2>{{ current.word }}</h2>
              <div class="meta">
                <span v-if="current.pos" class="pos">{{ current.pos }}</span>
                <span class="exams">{{ current.exams.join(' · ') }}</span>
              </div>
            </div>
            <button class="say" :class="{ on: speaking }" title="朗读" @click.stop="speak(current.word)">
              <svg viewBox="0 0 24 24">
                <path d="M5 9.5h3L12 6v12l-4-3.5H5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
                <path d="M15.5 9a4 4 0 0 1 0 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
              </svg>
            </button>
            <p class="hint">点一下卡片翻面看释义 · <kbd>空格</kbd></p>
          </div>

          <div class="face back">
            <div class="back-top">
              <h3>{{ current.word }}</h3>
              <span class="cefr" :class="cefrBand(current.cefr)">{{ current.cefr }}</span>
            </div>
            <ul class="defs">
              <li v-for="(line, i) in defLines" :key="i">{{ line }}</li>
            </ul>
            <p v-if="current.seen" class="foot">
              学过 {{ current.seen }} 次 · 忘 {{ current.lapses }} 次 · 写错 {{ current.wrong }} 次
            </p>
          </div>
        </div>

        <div class="grades">
          <button class="g again" :disabled="!flipped" @click="rate('again')">
            不认识 <kbd>1</kbd>
          </button>
          <button class="g hard" :disabled="!flipped" @click="rate('hard')">
            模糊 <kbd>2</kbd>
          </button>
          <button class="g good" :disabled="!flipped" @click="rate('good')">
            认识 <kbd>3</kbd>
          </button>
        </div>
        <p class="g-hint">先翻面再自评 —— 没看到释义就点「认识」，等于自欺欺人。</p>
      </div>

      <!-- 默写 -->
      <div v-else class="spell-area">
        <div class="prompt">
          <div class="prompt-head">
            <span class="tag">{{ lateLabel }}</span>
            <span class="cefr" :class="cefrBand(current.cefr)">{{ current.cefr }}</span>
            <span v-if="current.pos" class="pos-inline">{{ current.pos }}</span>
            <button class="say-text" @click="speak(current.word)">
              听发音
            </button>
          </div>
          <ul class="defs big">
            <li v-for="(line, i) in defLines" :key="i">{{ line }}</li>
          </ul>
        </div>

        <div v-if="!result" class="answer">
          <input
            ref="inputEl"
            v-model="typed"
            type="text"
            placeholder="写出这个单词…"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
          />
          <button class="primary" :disabled="!typed.trim()" @click="submit">提交</button>
          <button class="ghost" @click="reveal">想不起来</button>
        </div>

        <div v-else class="verdict" :class="{ ok: result.ok }">
          <div class="verdict-head">
            <b>{{ result.ok ? '写对了' : result.near ? '差一点' : '写错了' }}</b>
            <span class="answer-word">{{ result.answer }}</span>
          </div>
          <!-- 写对时上面已经把答案亮出来了，再逐字比一遍是重复信息 -->
          <div v-if="!result.ok && typed.trim()" class="chars">
            <span v-for="(d, i) in diff" :key="i" class="ch" :class="d.state">{{ d.ch }}</span>
          </div>
          <p v-if="!result.ok && typed.trim()" class="you-wrote">
            你写的是 <b>{{ typed }}</b>
          </p>
          <p v-else-if="!result.ok" class="you-wrote">没想起来就先记住它，复习队列会再排回来。</p>
          <button class="primary" @click="next">下一题 <kbd>Enter</kbd></button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped lang="scss">
.drill {
  max-width: 720px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;

  h1 {
    font-size: 27px;
    display: flex;
    align-items: baseline;
    gap: 9px;
    margin-bottom: 5px;

    em {
      font-family: var(--font-mono);
      font-style: normal;
      font-size: 9px;
      letter-spacing: 0.24em;
      color: var(--text-3);
    }
  }
}

.sub {
  font-size: 12.5px;
  color: var(--text-2);
  max-width: 44ch;
}

.tabs {
  flex: none;
  display: flex;
  padding: 3px;
  gap: 2px;
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);

  button {
    font-size: 12px;
    padding: 5px 14px;
    border-radius: calc(var(--radius-sm) - 2px);
    color: var(--text-3);
    transition: all var(--dur-fast) var(--ease-out);

    &:hover {
      color: var(--text-1);
    }

    &.on {
      color: var(--text-1);
      background: var(--bg-1);
      box-shadow: var(--shadow-1);
    }
  }
}

.bar {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  padding: 4px 11px;
  border-radius: 999px;
  color: var(--text-2);
  background: var(--bg-2);
  border: 1px solid transparent;
  transition: all var(--dur-fast) var(--ease-out);

  em {
    font-style: normal;
    font-family: var(--font-mono);
    font-size: 9.5px;
    color: var(--text-3);
  }

  &:hover {
    color: var(--text-1);
    background: var(--bg-3);
  }

  &.on {
    color: var(--text-1);
    background: var(--bg-1);
    border-color: var(--line-strong);
  }
}

.picks .chip {
  font-size: 11px;
}

.meter {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 10.5px;
  font-family: var(--font-mono);
  color: var(--text-3);

  .track {
    flex: 1;
    height: 2px;
    border-radius: 2px;
    background: var(--line);
    overflow: hidden;

    i {
      display: block;
      height: 100%;
      background: var(--accent);
      transition: width var(--dur-base) var(--ease-out);
    }
  }

  .rest {
    opacity: 0.75;
  }
}

/* ---- 闪卡 ---- */

.flip-area {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.stage {
  // 用 grid 叠层而不是绝对定位：两面的内容谁高，卡片就多高，
  // 释义长的词不会被裁掉半行，翻面时高度也不会突变
  display: grid;
  min-height: 320px;
  perspective: 1400px;
  cursor: pointer;
}

.face {
  grid-area: 1 / 1;
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 24px 26px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  backface-visibility: hidden;
  transition: transform var(--dur-slow, 420ms) var(--ease-out);
  overflow: hidden;
}

.front {
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.back {
  transform: rotateY(180deg);
  // safe center：短释义在卡片里居中，长释义自动回退成从顶部排，
  // 不会像普通 center 那样把首行推出可视区
  justify-content: safe center;
  gap: 10px;
  // 词义特别多的词（十来条）让它内部滚动，别把整页顶出视口
  max-height: 62vh;
  overflow-y: auto;
}

.stage.flipped {
  .front {
    transform: rotateY(-180deg);
  }

  .back {
    transform: rotateY(0);
  }
}

.cefr {
  font-family: var(--font-mono);
  font-size: 9px;
  padding: 1px 6px;
  border-radius: var(--radius-xs);
  color: var(--text-3);
  background: var(--bg-2);

  &.a {
    color: color-mix(in srgb, var(--good) 80%, var(--text-1));
    background: color-mix(in srgb, var(--good) 12%, transparent);
  }

  &.b1 {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }

  &.b2 {
    color: var(--amber);
    background: color-mix(in srgb, var(--amber) 12%, transparent);
  }

  &.c {
    color: var(--bad);
    background: color-mix(in srgb, var(--bad) 12%, transparent);
  }
}

.front > .cefr {
  position: absolute;
  top: 18px;
  left: 20px;
}

.word-main {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;

  h2 {
    font-family: var(--font-mono);
    font-size: 40px;
    font-weight: 500;
    letter-spacing: -0.02em;
  }
}

.meta {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 10.5px;
  color: var(--text-3);

  .pos {
    font-style: italic;
  }

  .exams {
    opacity: 0.8;
  }
}

.say {
  position: absolute;
  top: 16px;
  right: 18px;
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  color: var(--text-3);
  border-radius: 50%;
  transition: all var(--dur-fast) var(--ease-out);

  svg {
    width: 18px;
    height: 18px;
  }

  &:hover,
  &.on {
    color: var(--accent);
    background: var(--accent-soft);
  }
}

.hint {
  position: absolute;
  bottom: 18px;
  font-size: 10.5px;
  color: var(--text-3);
  opacity: 0.8;

  kbd {
    font-family: var(--font-mono);
    font-size: 9.5px;
    padding: 1px 4px;
    border-radius: var(--radius-xs);
    background: var(--bg-2);
    border: 1px solid var(--line);
  }
}

.back-top {
  display: flex;
  align-items: center;
  gap: 10px;

  h3 {
    font-family: var(--font-mono);
    font-size: 22px;
    font-weight: 500;
  }
}

.defs {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-1);

  li {
    padding-left: 13px;
    position: relative;

    &::before {
      content: '';
      position: absolute;
      left: 0;
      top: 0.72em;
      width: 3px;
      height: 3px;
      border-radius: 50%;
      background: var(--text-3);
      opacity: 0.6;
    }
  }

  &.big {
    font-size: 14.5px;
    line-height: 1.7;
    gap: 3px;
  }
}

.foot {
  font-size: 10.5px;
  color: var(--text-3);
}

.grades {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.g {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 11px;
  font-size: 12.5px;
  border-radius: var(--radius-md);
  border: 1px solid var(--line);
  background: var(--bg-1);
  color: var(--text-2);
  transition: all var(--dur-fast) var(--ease-out);

  kbd {
    font-family: var(--font-mono);
    font-size: 9px;
    padding: 0 4px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--line);
    color: var(--text-3);
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  &:not(:disabled):hover {
    transform: translateY(-1px);
    box-shadow: var(--shadow-1);
  }

  &.again:not(:disabled):hover {
    color: var(--bad);
    border-color: var(--bad-line);
    background: var(--bad-soft);
  }

  &.hard:not(:disabled):hover {
    color: var(--amber);
    border-color: var(--amber-line);
    background: var(--amber-soft);
  }

  &.good:not(:disabled):hover {
    color: var(--good);
    border-color: color-mix(in srgb, var(--good) 40%, transparent);
    background: var(--good-soft);
  }
}

.g-hint {
  font-size: 10.5px;
  color: var(--text-3);
  text-align: center;
}

/* ---- 默写 ---- */

.spell-area {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.prompt {
  padding: 22px 24px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.prompt-head {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 10.5px;
  color: var(--text-3);

  .tag {
    font-family: var(--font-mono);
    font-size: 9px;
    letter-spacing: 0.1em;
    padding: 1px 6px;
    border-radius: var(--radius-xs);
    color: var(--accent);
    background: var(--accent-soft);
  }

  .say-text {
    margin-left: auto;
    font-size: 10.5px;
    color: var(--text-3);
    padding: 2px 8px;
    border-radius: 999px;
    border: 1px solid var(--line);
    transition: all var(--dur-fast) var(--ease-out);

    &:hover {
      color: var(--accent);
      border-color: var(--accent-line);
    }
  }
}

.pos-inline {
  font-size: 10.5px;
  font-style: italic;
  color: var(--text-3);
}

.answer {
  display: flex;
  gap: 8px;

  input {
    flex: 1;
    min-width: 0;
    padding: 13px 16px;
    font-family: var(--font-mono);
    font-size: 20px;
    letter-spacing: 0.01em;
    background: var(--bg-1);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    outline: none;
    transition: border-color var(--dur-fast) var(--ease-out);

    &:focus {
      border-color: var(--accent-line);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }

    &::placeholder {
      font-size: 13px;
      letter-spacing: 0;
      color: var(--text-3);
    }
  }
}

.primary,
.ghost {
  padding: 0 20px;
  font-size: 12.5px;
  border-radius: var(--radius-md);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  transition: all var(--dur-fast) var(--ease-out);

  kbd {
    font-family: var(--font-mono);
    font-size: 9px;
    padding: 0 4px;
    border-radius: var(--radius-xs);
    border: 1px solid color-mix(in srgb, currentColor 30%, transparent);
    opacity: 0.75;
  }
}

.primary {
  padding: 13px 20px;
  background: var(--accent);
  color: #fff;
  font-weight: 500;

  &:hover:not(:disabled) {
    filter: brightness(1.08);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.ghost {
  padding: 11px 20px;
  border: 1px solid var(--line);
  color: var(--text-2);

  &:hover {
    color: var(--text-1);
    border-color: var(--line-strong);
  }
}

.verdict {
  padding: 18px 20px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--bad-line);
  background: var(--bad-soft);
  display: flex;
  flex-direction: column;
  gap: 10px;

  &.ok {
    border-color: color-mix(in srgb, var(--good) 40%, transparent);
    background: var(--good-soft);
  }

  .verdict-head {
    display: flex;
    align-items: baseline;
    gap: 12px;

    b {
      font-size: 12.5px;
      color: var(--bad);
    }

    .answer-word {
      font-family: var(--font-mono);
      font-size: 22px;
      color: var(--text-1);
    }
  }

  &.ok .verdict-head b {
    color: var(--good);
  }

  .primary {
    align-self: flex-start;
    padding: 9px 16px;
  }
}

.chars {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;

  .ch {
    font-family: var(--font-mono);
    font-size: 17px;
    padding: 1px 2px;
    border-radius: var(--radius-xs);

    &.hit {
      color: var(--text-1);
    }

    &.miss {
      color: var(--bad);
      background: color-mix(in srgb, var(--bad) 16%, transparent);
      text-decoration: line-through;
      text-decoration-thickness: 1px;
    }

    &.absent {
      color: var(--text-2);
      border-bottom: 1px dashed color-mix(in srgb, var(--bad) 55%, transparent);
    }

    &.extra {
      color: var(--bad);
      opacity: 0.65;
      text-decoration: line-through;
    }
  }
}

.you-wrote {
  font-size: 11.5px;
  color: var(--text-2);

  b {
    font-family: var(--font-mono);
    color: var(--text-1);
  }
}

/* ---- 完成 / 空态 ---- */

.finish {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 22px;
  padding: 34px 24px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
}

.ring {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;

  b {
    font-family: var(--font-mono);
    font-size: 44px;
    font-weight: 500;
    color: var(--accent);

    em {
      font-style: normal;
      font-size: 16px;
      opacity: 0.7;
    }
  }

  span {
    font-size: 11px;
    color: var(--text-3);
  }
}

.tally {
  display: flex;
  gap: 34px;

  div {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;

    b {
      font-family: var(--font-mono);
      font-size: 17px;
      font-weight: 500;
    }

    span {
      font-size: 10.5px;
      color: var(--text-3);
    }
  }
}

.acts {
  display: flex;
  gap: 8px;
}

.empty {
  padding: 46px 24px;
  text-align: center;
  font-size: 12.5px;
  color: var(--text-2);
  border: 1px dashed var(--line);
  border-radius: var(--radius-lg);
  display: flex;
  flex-direction: column;
  gap: 7px;

  .tip {
    font-size: 10.5px;
    color: var(--text-3);
  }

  code {
    font-family: var(--font-mono);
    font-size: 10.5px;
  }
}
</style>
