<script setup lang="ts">
/**
 * 词网。
 *
 * 不做「背单词」那套打卡逻辑 —— 那是另一个产品。
 * 这里只解决一件事：把训练里反复出现的词，按主题聚在一起看，配上例句和构词线索。
 */
import { computed, onMounted, ref } from 'vue'
import type { ExamWord, ExamWords, Lexicon, LexiWord } from '@shared/types'
import { LEVEL_ORDER } from '@shared/types'
import { useSpeech } from '@/composables/useSpeech'

const { speak, speaking } = useSpeech()

const data = ref<Lexicon>({ themes: [], words: [] })
const theme = ref<string>('all')
const keyword = ref('')
const openKey = ref<string | null>(null)
const loading = ref(true)

/** 词表：自建主题词网的另一种视图，按 CEFR 分级浏览，和背单词共用同一份词源 */
const examData = ref<ExamWords>({ lists: [], meta: {} })
const examLoading = ref(true)
const tab = ref<'themes' | 'exam'>('themes')
const examKey = ref<string>('cet4')
const band = ref<string>('all')
const shown = ref(120)

onMounted(async () => {
  try {
    data.value = await window.api.lexicon.get()
  } finally {
    loading.value = false
  }
  try {
    examData.value = await window.api.examWords.get()
    const first = examData.value.lists[0]
    if (first) examKey.value = first.exam
  } finally {
    examLoading.value = false
  }
})

const themeColor = computed(() => {
  const map = new Map(data.value.themes.map((t) => [t.id, t.color]))
  return (id: string): string => map.get(id) ?? 'var(--accent)'
})

const themeName = computed(() => {
  const map = new Map(data.value.themes.map((t) => [t.id, t.name]))
  return (id: string): string => map.get(id) ?? id
})

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return data.value.words
    .filter((w) => (theme.value === 'all' ? true : w.theme === theme.value))
    .filter((w) =>
      kw ? w.word.toLowerCase().includes(kw) || w.meaning.includes(kw) : true
    )
    .sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level))
})

const countByTheme = computed(() => {
  const map = new Map<string, number>()
  for (const w of data.value.words) map.set(w.theme, (map.get(w.theme) ?? 0) + 1)
  return map
})

function toggleOpen(w: LexiWord): void {
  const key = `${w.theme}:${w.word}`
  openKey.value = openKey.value === key ? null : key
}

function isOpen(w: LexiWord): boolean {
  return openKey.value === `${w.theme}:${w.word}`
}

/** 合并视图里一个词可能出现在多个考试里 */
interface MergedWord extends ExamWord {
  exams: string[]
}

/** CEFR 六档归成四段，筛选项才不至于排一长串 */
function bandOf(cefr: string): 'a' | 'b1' | 'b2' | 'c' | 'other' {
  if (cefr === 'A1' || cefr === 'A2') return 'a'
  if (cefr === 'B1') return 'b1'
  if (cefr === 'B2') return 'b2'
  if (cefr === 'C1' || cefr === 'C2') return 'c'
  return 'other'
}

const BANDS = [
  { id: 'all', label: '全部' },
  { id: 'a', label: 'A1–A2' },
  { id: 'b1', label: 'B1' },
  { id: 'b2', label: 'B2' },
  { id: 'c', label: 'C1–C2' }
] as const

/** 全表去重后的词数 */
const dedupCount = computed(() => {
  const set = new Set<string>()
  for (const l of examData.value.lists) for (const w of l.words) set.add(w.word.toLowerCase())
  return set.size
})

const examRows = computed<MergedWord[]>(() => {
  const kw = keyword.value.trim().toLowerCase()
  let rows: MergedWord[]

  if (examKey.value === 'all') {
    const map = new Map<string, MergedWord>()
    for (const list of examData.value.lists) {
      for (const w of list.words) {
        const key = w.word.toLowerCase()
        const hit = map.get(key)
        if (!hit) {
          map.set(key, { ...w, exams: [list.name] })
          continue
        }
        hit.exams.push(list.name)
        // 合并时取等级最低的那条，其余字段跟着它走
        if (w.rank < hit.rank) {
          hit.rank = w.rank
          hit.cefr = w.cefr
          hit.def = w.def
          hit.pos = w.pos
        }
      }
    }
    rows = [...map.values()].sort((a, b) => a.rank - b.rank)
  } else {
    const list = examData.value.lists.find((l) => l.exam === examKey.value)
    rows = (list?.words ?? []).map((w) => ({ ...w, exams: [] }))
  }

  if (band.value !== 'all') rows = rows.filter((w) => bandOf(w.cefr) === band.value)
  if (kw) rows = rows.filter((w) => w.word.toLowerCase().includes(kw) || w.def.includes(kw))
  return rows
})

/** 切考试/换档位时把「显示更多」的计数归零，否则一进来就是几百行 */
function pickExam(key: string): void {
  examKey.value = key
  shown.value = 120
}
</script>

<template>
  <div class="lexicon">
    <header class="head">
      <div>
        <h1>词网 <em>LEXICON</em></h1>
        <p v-if="tab === 'themes'" class="sub">
          共 <b>{{ data.words.length }}</b> 个词条，
          <b>{{ data.themes.length }}</b> 个主题。点开看例句与构词线索。
        </p>
        <p v-else class="sub">
          共 <b>{{ examData.lists.length }}</b> 个主题、<b>{{ dedupCount }}</b> 个词条，
          按 CEFR 由低到高排列。词源在数据目录的 <code>lexicon.json</code>。
        </p>
      </div>
      <div class="head-right">
        <div class="tabs">
          <button :class="{ on: tab === 'themes' }" @click="tab = 'themes'">主题词网</button>
          <button :class="{ on: tab === 'exam' }" @click="tab = 'exam'">分级词表</button>
        </div>
        <label class="search">
          <svg viewBox="0 0 24 24">
            <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.7" />
            <path d="M16 16l4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
          </svg>
          <input v-model="keyword" type="text" placeholder="搜单词或释义" spellcheck="false" />
        </label>
      </div>
    </header>

    <template v-if="tab === 'themes'">
    <div class="chips">
      <button class="chip" :class="{ on: theme === 'all' }" @click="theme = 'all'">
        全部 <em>{{ data.words.length }}</em>
      </button>
      <button
        v-for="t in data.themes"
        :key="t.id"
        class="chip"
        :class="{ on: theme === t.id }"
        :style="{ '--c': t.color }"
        @click="theme = t.id"
      >
        <span class="dot" />{{ t.name }}
        <em>{{ countByTheme.get(t.id) ?? 0 }}</em>
      </button>
    </div>

    <div v-if="loading" class="empty">正在读取词库…</div>

    <div v-else-if="filtered.length === 0" class="empty">
      没有匹配的词条。词库在数据目录的 <code>lexicon.json</code> 里，可以自己加词。
    </div>

    <div v-else class="grid">
      <article
        v-for="w in filtered"
        :key="`${w.theme}:${w.word}`"
        class="word"
        :class="{ open: isOpen(w) }"
        :style="{ '--c': themeColor(w.theme) }"
        @click="toggleOpen(w)"
      >
        <div class="top">
          <h3>{{ w.word }}</h3>
          <button
            class="say"
            :class="{ on: speaking }"
            title="朗读"
            @click.stop="speak(w.word)"
          >
            <svg viewBox="0 0 24 24">
              <path
                d="M5 9.5h3L12 6v12l-4-3.5H5z"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linejoin="round"
              />
              <path
                d="M15.5 9a4 4 0 0 1 0 6"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
              />
            </svg>
          </button>
        </div>

        <div class="meta">
          <span class="phon">{{ w.phonetic }}</span>
          <span class="pos">{{ w.pos }}</span>
          <span class="lv">{{ w.level }}</span>
        </div>

        <p class="meaning">{{ w.meaning }}</p>

        <div class="extra">
          <p class="example">{{ w.example }}</p>
          <p class="zh">{{ w.exampleZh }}</p>
          <p v-if="w.root" class="root"><b>构词</b>{{ w.root }}</p>
        </div>

        <span class="theme-tag">{{ themeName(w.theme) }}</span>
      </article>
    </div>
    </template>

    <template v-else>
      <div class="chips">
        <button
          v-for="l in examData.lists"
          :key="l.exam"
          class="chip"
          :class="{ on: examKey === l.exam }"
          @click="pickExam(l.exam)"
        >
          {{ l.name }} <em>{{ l.words.length }}</em>
        </button>
        <button class="chip" :class="{ on: examKey === 'all' }" @click="pickExam('all')">
          全库去重 <em>{{ dedupCount }}</em>
        </button>
      </div>

      <div class="chips bands">
        <button
          v-for="b in BANDS"
          :key="b.id"
          class="chip"
          :class="{ on: band === b.id }"
          @click="band = b.id; shown = 120"
        >
          {{ b.label }}
        </button>
      </div>

      <div v-if="examLoading" class="empty">正在读取词表…</div>
      <div v-else-if="examRows.length === 0" class="empty">
        没有匹配的词条。词库在数据目录的 <code>lexicon.json</code> 里，可以自己加词。
      </div>
      <div v-else class="elist">
        <article v-for="(w, i) in examRows.slice(0, shown)" :key="`${examKey}:${w.word}`" class="ew">
          <span class="rk">{{ examKey === 'all' ? i + 1 : w.rank }}</span>
          <div class="ew-body">
            <div class="ew-top">
              <h3>{{ w.word }}</h3>
              <button class="say" :class="{ on: speaking }" title="朗读" @click.stop="speak(w.word)">
                <svg viewBox="0 0 24 24">
                  <path d="M5 9.5h3L12 6v12l-4-3.5H5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
                  <path d="M15.5 9a4 4 0 0 1 0 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
                </svg>
              </button>
              <span v-if="w.pos" class="pos">{{ w.pos }}</span>
              <span class="cefr" :class="bandOf(w.cefr)">{{ w.cefr }}</span>
              <span v-if="w.exams.length" class="exams">{{ w.exams.join(' · ') }}</span>
            </div>
            <p class="def">{{ w.def }}</p>
          </div>
        </article>
        <button v-if="shown < examRows.length" class="more" @click="shown += 300">
          显示更多（还有 {{ examRows.length - shown }} 条）
        </button>
      </div>
    </template>

  </div>
</template>

<style scoped lang="scss">
.lexicon {
  max-width: 1180px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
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

  b {
    color: var(--text-1);
  }
}

.search {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 11px;
  width: 230px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  @include focus-ring;

  svg {
    width: 15px;
    height: 15px;
    color: var(--text-3);
    flex: none;
  }

  input {
    flex: 1;
    min-width: 0;
    background: none;
    border: none;
    outline: none;
    font-size: 12.5px;

    &::placeholder {
      color: var(--text-3);
    }
  }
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

  .dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--c);
    box-shadow: 0 0 7px var(--c);
  }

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

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(248px, 1fr));
  gap: 11px;
  align-items: start;
}

.word {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 15px 13px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-left: 2px solid color-mix(in srgb, var(--c) 55%, transparent);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition:
    border-color var(--dur-fast) var(--ease-out),
    box-shadow var(--dur-fast) var(--ease-out);

  &:hover {
    box-shadow: var(--shadow-1);
    border-color: var(--line-strong);
  }

  h3 {
    font-family: var(--font-mono);
    font-size: 15.5px;
    font-weight: 500;
    letter-spacing: -0.01em;
  }

  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .say {
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
    color: var(--text-3);
    border-radius: 50%;
    transition: all var(--dur-fast) var(--ease-out);

    svg {
      width: 15px;
      height: 15px;
    }

    &:hover {
      color: var(--c);
      background: color-mix(in srgb, var(--c) 12%, transparent);
    }
  }

  .meta {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 10px;

    .phon {
      font-family: var(--font-mono);
      color: var(--text-3);
    }

    .pos {
      color: var(--text-3);
      font-style: italic;
    }

    .lv {
      margin-left: auto;
      font-family: var(--font-mono);
      font-size: 9px;
      padding: 0 5px;
      border-radius: var(--radius-xs);
      color: var(--c);
      background: color-mix(in srgb, var(--c) 13%, transparent);
    }
  }

  .meaning {
    font-size: 12px;
    line-height: 1.65;
    color: var(--text-1);
  }

  // 例句默认收起，点开才展开 —— 一屏能扫更多词
  .extra {
    display: grid;
    grid-template-rows: 0fr;
    opacity: 0;
    transition:
      grid-template-rows var(--dur-base) var(--ease-out),
      opacity var(--dur-base) var(--ease-out);

    > * {
      overflow: hidden;
    }
  }

  &.open .extra {
    grid-template-rows: 1fr;
    opacity: 1;
    margin-top: 4px;
  }

  .example {
    font-size: 11.5px;
    line-height: 1.7;
    color: var(--text-2);
    font-style: italic;
    padding-top: 8px;
    border-top: 1px dashed var(--line);
  }

  .zh {
    font-size: 11px;
    line-height: 1.7;
    color: var(--text-3);
    margin-top: 3px;
  }

  .root {
    margin-top: 7px;
    font-size: 10.5px;
    line-height: 1.7;
    color: var(--text-3);

    b {
      display: inline-block;
      margin-right: 6px;
      font-weight: 500;
      color: var(--c);
    }
  }

  .theme-tag {
    position: absolute;
    right: 12px;
    bottom: 10px;
    font-size: 9px;
    color: var(--text-3);
    opacity: 0;
    transition: opacity var(--dur-fast) var(--ease-out);
  }

  &:hover .theme-tag {
    opacity: 1;
  }
}

.empty {
  padding: 50px 20px;
  text-align: center;
  font-size: 12.5px;
  color: var(--text-3);
  border: 1px dashed var(--line);
  border-radius: var(--radius-lg);

  code {
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--text-2);
  }
}

/* ---------- 分级词表 ---------- */

.head-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}

.tabs {
  display: flex;
  padding: 3px;
  gap: 2px;
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);

  button {
    font-size: 12px;
    padding: 5px 13px;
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

.head-right .search {
  width: 196px;
}

// 档位筛选比考试筛选弱一档，避免两排胶囊抢注意力
.bands {
  margin-top: -8px;

  .chip {
    font-size: 10.5px;
    padding: 3px 9px;
  }
}

.elist {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ew {
  display: flex;
  align-items: baseline;
  gap: 13px;
  padding: 9px 13px 9px 10px;
  border-radius: var(--radius-sm);
  border-left: 2px solid transparent;
  transition: background var(--dur-fast) var(--ease-out);

  &:hover {
    background: var(--bg-1);
    border-left-color: var(--line-strong);
  }

  .rk {
    flex: none;
    width: 40px;
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--text-3);
    text-align: right;
    opacity: 0.75;
  }
}

.ew-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.ew-top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;

  h3 {
    font-family: var(--font-mono);
    font-size: 13.5px;
    font-weight: 500;
    letter-spacing: -0.01em;
  }

  .say {
    width: 19px;
    height: 19px;
    display: grid;
    place-items: center;
    color: var(--text-3);
    border-radius: 50%;
    transition: all var(--dur-fast) var(--ease-out);

    svg {
      width: 13px;
      height: 13px;
    }

    &:hover {
      color: var(--text-1);
      background: var(--bg-3);
    }
  }

  .pos {
    font-size: 10px;
    font-style: italic;
    color: var(--text-3);
  }

  .exams {
    margin-left: auto;
    font-size: 9.5px;
    color: var(--text-3);
    opacity: 0.8;
  }
}

// CEFR 档位着色：越难越暖，和星港难度语义保持一致
.cefr {
  font-family: var(--font-mono);
  font-size: 9px;
  padding: 0 5px;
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

.def {
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.more {
  align-self: center;
  margin-top: 14px;
  font-size: 11.5px;
  padding: 7px 18px;
  border-radius: 999px;
  color: var(--text-2);
  background: var(--bg-2);
  border: 1px solid var(--line);
  transition: all var(--dur-fast) var(--ease-out);

  &:hover {
    color: var(--text-1);
    background: var(--bg-3);
    border-color: var(--line-strong);
  }
}
</style>
