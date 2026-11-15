<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { Passage, Question } from '@shared/types'
import PassagePanel from '@/components/PassagePanel.vue'
import QuestionCard from '@/components/QuestionCard.vue'
import { useLibraryStore } from '@/stores/library'
import { usePracticeStore } from '@/stores/practice'
import { useSettingsStore } from '@/stores/settings'

interface Group {
  passage: Passage | null
  questions: Question[]
}

const route = useRoute()
const router = useRouter()
const practice = usePracticeStore()
const library = useLibraryStore()
const settings = useSettingsStore()

const packId = computed(() => String(route.params.packId ?? ''))
const notFound = ref(false)
const activeGroup = ref(0)
const favorites = ref<Set<string>>(new Set())
const askedConfirm = ref(false)

const pack = computed(() => practice.pack)
const revealed = computed(() => practice.result !== null)

const groups = computed<Group[]>(() => {
  const p = pack.value
  if (!p) return []
  if (p.passages.length === 0) return [{ passage: null, questions: p.questions }]

  const qById = new Map(p.questions.map((q) => [q.id, q]))
  const used = new Set<string>()
  const out: Group[] = []

  for (const pg of p.passages) {
    const questions = pg.questionIds
      .map((id) => qById.get(id))
      .filter((q): q is Question => Boolean(q))
    questions.forEach((q) => used.add(q.id))
    out.push({ passage: pg, questions })
  }

  // 没被任何材料引用的题（词汇/语法附加题）并入最后一组
  const orphan = p.questions.filter((q) => !used.has(q.id))
  if (orphan.length) {
    const last = out[out.length - 1]
    if (last) last.questions = [...last.questions, ...orphan]
    else out.push({ passage: null, questions: orphan })
  }

  return out
})

const current = computed<Group | null>(() => groups.value[activeGroup.value] ?? null)
const visibleQuestions = computed(() => current.value?.questions ?? [])
const hasPassage = computed(() => Boolean(current.value?.passage))

const gradedMap = computed(() => {
  const m = new Map<string, boolean>()
  for (const d of practice.result?.details ?? []) m.set(d.questionId, d.correct)
  return m
})

const unanswered = computed(() => practice.total - practice.answered)

/**
 * 分组切换标签。
 *
 * 成套卷的材料标题若按「Part I · Writing」这种约定编号（精练苍穹三卷），
 * 直接取罗马编号显示比「篇 1…篇 6」有意义得多；其余情况（真题卷里
 * 「Part III Section A 完形填空」这类标题，Part 编号会重复）一律退回「篇 N」。
 * 完整标题放 title 属性里，悬停可见。
 */
const ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ']

function tabLabel(index: number): string {
  const passage = groups.value[index]?.passage
  if (passage?.title && /^Part\s+[IVXLC]+\s*[·:：]/.test(passage.title)) {
    return ROMAN[index] ?? String(index + 1)
  }
  return `篇 ${index + 1}`
}

function tabTitle(index: number): string {
  const passage = groups.value[index]?.passage
  return passage?.title ?? `篇 ${index + 1}`
}

async function loadFavorites(): Promise<void> {
  const list = await window.api.favorite.list()
  favorites.value = new Set(list.map((f) => f.questionId))
}

async function loadPack(id: string): Promise<void> {
  activeGroup.value = 0
  askedConfirm.value = false
  const ok = await practice.open(id)
  // 被授权拦下时 pack 也是 null，但提示语完全不同，不能落到「找不到内容包」
  notFound.value = !ok && !practice.lockMessage
  if (ok) await loadFavorites()
}

onMounted(() => loadPack(packId.value))

// 同一路由下换包（历史前进后退、上一套/下一套）时组件会被复用，
// onMounted 不再触发，必须自己跟着参数重新载入，否则会留着上一个包的题目。
watch(packId, (id, prev) => {
  if (id && id !== prev) void loadPack(id)
})

function answerOf(questionId: string): string | string[] | undefined {
  return practice.answers[questionId]
}

function onAnswer(questionId: string, value: string | string[]): void {
  practice.setAnswer(questionId, value)
}

async function toggleFavorite(questionId: string): Promise<void> {
  const on = await window.api.favorite.toggle(questionId, packId.value)
  const next = new Set(favorites.value)
  if (on) next.add(questionId)
  else next.delete(questionId)
  favorites.value = next
}

async function submit(): Promise<void> {
  if (unanswered.value > 0 && !askedConfirm.value) {
    askedConfirm.value = true
    return
  }
  const res = await practice.submit()
  if (res) {
    await library.load(true)
    router.push(`/result/${packId.value}`)
  }
}

function cancelSubmit(): void {
  askedConfirm.value = false
}

function exit(): void {
  practice.reset()
  router.push('/library')
}
</script>

<template>
  <div class="practice">
    <header class="bar">
      <button class="icon-btn" title="返回训练库" @click="exit">
        <svg viewBox="0 0 24 24"><path d="M19 12H6M12 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </button>

      <div class="title-block">
        <h1>{{ pack?.title ?? '练习' }}</h1>
        <span class="meta" v-if="pack">
          {{ pack.level }} · {{ pack.skills.length }} 项能力 · {{ pack.questions.length }} 题
        </span>
      </div>

      <div v-if="!practice.lockMessage && !notFound" class="progress-block">
        <div class="progress-text">
          <span>已答 {{ practice.answered }} / {{ practice.total }}</span>
          <span class="pct">{{ Math.round(practice.progress * 100) }}%</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" :style="{ width: `${practice.progress * 100}%` }" />
        </div>
      </div>

      <button
        v-if="!practice.lockMessage && !notFound"
        class="submit"
        :disabled="practice.submitting || revealed"
        @click="submit"
      >
        {{ practice.submitting ? '判分中…' : '交卷' }}
      </button>
    </header>

    <div v-if="practice.lockMessage" class="state locked">
      <svg class="lock-icon" viewBox="0 0 24 24">
        <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6" />
        <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
      </svg>
      <p>{{ practice.lockMessage }}</p>
      <div class="state-actions">
        <button class="primary" @click="router.push('/settings')">去激活</button>
        <button class="ghost" @click="router.push('/library')">回到训练库</button>
      </div>
    </div>

    <div v-else-if="notFound" class="state">
      <p>找不到这个训练包，可能已被移除。</p>
      <button class="ghost" @click="router.push('/library')">回到训练库</button>
    </div>

    <div v-else-if="practice.loading && !pack" class="state">
      <p>正在载入…</p>
    </div>

    <div v-else-if="pack" class="work" :class="{ 'no-passage': !hasPassage }">
      <aside v-if="hasPassage && current?.passage" class="left">
        <div class="group-tabs" v-if="groups.length > 1">
          <button
            v-for="i in groups.length"
            :key="i"
            class="g-tab"
            :class="{ on: activeGroup === i - 1 }"
            :title="tabTitle(i - 1)"
            @click="activeGroup = i - 1"
          >
            {{ tabLabel(i - 1) }}
          </button>
        </div>
        <PassagePanel
          :key="`${packId}:${current.passage.id}`"
          :passage="current.passage"
          :pack-id="packId"
          :show-translation-default="settings.value.showTranslation"
        />
      </aside>

      <section class="right">
        <div v-if="groups.length > 1" class="group-tabs compact">
          <button
            v-for="i in groups.length"
            :key="i"
            class="g-tab"
            :class="{ on: activeGroup === i - 1 }"
            :title="tabTitle(i - 1)"
            @click="activeGroup = i - 1"
          >
            {{ tabLabel(i - 1) }}
          </button>
        </div>

        <QuestionCard
          v-for="(q, i) in visibleQuestions"
          :id="`q-${q.id}`"
          :key="q.id"
          :question="q"
          :index="practice.pack ? practice.pack.questions.findIndex((x) => x.id === q.id) : i"
          :model-value="answerOf(q.id)"
          :revealed="revealed"
          :correct="gradedMap.get(q.id)"
          :favorited="favorites.has(q.id)"
          @update:model-value="(v) => onAnswer(q.id, v)"
          @toggle-favorite="toggleFavorite(q.id)"
        />
      </section>
    </div>

    <div v-if="askedConfirm && !revealed" class="dialog-mask" @click.self="cancelSubmit">
      <div class="dialog">
        <h3>还有 {{ unanswered }} 题没答</h3>
        <p>交卷后不能再修改答案，未答的题按错处理。</p>
        <div class="actions">
          <button class="ghost" @click="cancelSubmit">继续作答</button>
          <button class="submit" @click="submit">仍然交卷</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.practice {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg-0);
  position: relative;
}

.bar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 11px 20px;
  background: var(--bg-1);
  border-bottom: 1px solid var(--line);
}

.icon-btn {
  width: 30px;
  height: 30px;
  flex: none;
  display: grid;
  place-items: center;
  color: var(--text-2);
  border-radius: var(--radius-sm);
  transition: all var(--dur-fast) var(--ease-out);

  svg {
    width: 17px;
    height: 17px;
  }

  &:hover {
    color: var(--text-1);
    background: var(--bg-2);
  }
}

.title-block {
  min-width: 0;
  flex: 1;

  h1 {
    font-size: 15px;
    @include ellipsis(1);
  }
}

.meta {
  font-size: 10.5px;
  color: var(--text-3);
}

.progress-block {
  width: 200px;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 5px;

  @include respond(narrow) {
    display: none;
  }
}

.progress-text {
  display: flex;
  justify-content: space-between;
  font-size: 10.5px;
  color: var(--text-3);
}

.pct {
  font-family: var(--font-mono);
  color: var(--accent);
}

.progress-track {
  height: 4px;
  border-radius: 999px;
  background: var(--bg-3);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--accent-deep), var(--accent));
  transition: width var(--dur-base) var(--ease-out);
}

.submit {
  flex: none;
  padding: 7px 17px;
  font-size: 12.5px;
  font-weight: 500;
  color: #fff;
  background: var(--accent-deep);
  border-radius: var(--radius-sm);
  transition: all var(--dur-fast) var(--ease-out);

  &:hover:not(:disabled) {
    filter: brightness(1.1);
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
}

.work {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(430px, 0.92fr);

  &.no-passage {
    grid-template-columns: 1fr;
  }

  @include respond(narrow) {
    grid-template-columns: 1fr;

    .left {
      display: none;
    }
  }
}

.left {
  min-height: 0;
  overflow-y: auto;
  padding: 24px 28px 40px;
  border-right: 1px solid var(--line);
  background: var(--bg-0);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.right {
  min-height: 0;
  overflow-y: auto;
  padding: 20px 22px 40px;
  display: flex;
  flex-direction: column;
  gap: 12px;

  .no-passage & {
    max-width: 880px;
    width: 100%;
    margin: 0 auto;
    padding: 26px 30px 48px;
  }
}

.group-tabs {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;

  &.compact {
    padding-bottom: 2px;
  }
}

.g-tab {
  font-size: 11px;
  padding: 3px 10px;
  border-radius: 999px;
  color: var(--text-3);
  background: var(--bg-2);
  border: 1px solid transparent;

  &.on {
    color: var(--accent);
    background: var(--accent-soft);
    border-color: var(--accent-line);
  }
}

.state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  color: var(--text-3);
  font-size: 13px;
}

.ghost {
  padding: 6px 14px;
  font-size: 12px;
  color: var(--text-2);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);

  &:hover {
    color: var(--text-1);
    border-color: var(--line-strong);
  }
}

.state.locked {
  gap: 16px;
  color: var(--text-2);

  .lock-icon {
    width: 34px;
    height: 34px;
    color: var(--amber);
  }

  p {
    max-width: 420px;
    text-align: center;
    line-height: 1.75;
    white-space: pre-line;
  }
}

.state-actions {
  display: flex;
  gap: 10px;

  .primary {
    padding: 6px 18px;
    font-size: 12px;
    font-weight: 500;
    color: #fff;
    background: var(--accent);
    border-radius: var(--radius-sm);

    &:hover {
      filter: brightness(1.08);
    }
  }
}

.dialog-mask {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.42);
  backdrop-filter: blur(3px);
  display: grid;
  place-items: center;
  z-index: 50;
}

.dialog {
  width: 340px;
  padding: 22px 24px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-3);
  display: flex;
  flex-direction: column;
  gap: 9px;

  h3 {
    font-size: 16px;
  }

  p {
    font-size: 12.5px;
    color: var(--text-2);
    line-height: 1.65;
  }
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: 9px;
  margin-top: 6px;
}
</style>
