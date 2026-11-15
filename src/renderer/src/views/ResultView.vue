<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { GradeDetail } from '@shared/types'
import { splitExplain } from '@shared/explain'
import { useLibraryStore } from '@/stores/library'
import { usePracticeStore } from '@/stores/practice'

const route = useRoute()
const router = useRouter()
const practice = usePracticeStore()
const library = useLibraryStore()

const packId = computed(() => String(route.params.packId ?? ''))
const result = computed(() => practice.result)
const pack = computed(() => practice.pack)

const total = computed(() => result.value?.total ?? 0)
const correctCount = computed(() => result.value?.correct ?? 0)
const manualCount = computed(
  () => result.value?.details.filter((d) => d.manual).length ?? 0
)
const autoTotal = computed(() => Math.max(1, total.value - manualCount.value))
const accuracy = computed(() => correctCount.value / autoTotal.value)

const ringDash = computed(() => {
  const r = 54
  const c = 2 * Math.PI * r
  return { c, offset: c * (1 - accuracy.value) }
})

const verdict = computed(() => {
  const a = accuracy.value
  if (a >= 0.9) return { text: '稳', tone: 'good' }
  if (a >= 0.75) return { text: '不错', tone: 'accent' }
  if (a >= 0.5) return { text: '还有空间', tone: 'amber' }
  return { text: '需要重练', tone: 'bad' }
})

const detailMap = computed(() => {
  const m = new Map<string, GradeDetail>()
  for (const d of result.value?.details ?? []) m.set(d.questionId, d)
  return m
})

function fmt(v: string | string[] | undefined): string {
  if (v === undefined || v === null) return '未作答'
  if (Array.isArray(v)) return v.length ? v.join(' → ') : '未作答'
  return String(v).trim() || '未作答'
}

function fmtExpected(v: string | string[]): string {
  return Array.isArray(v) ? v.join(' → ') : String(v)
}

onMounted(async () => {
  if (!result.value) {
    const ok = await practice.open(packId.value)
    if (!ok) router.replace('/library')
  }
  await library.load(true)
})

function retry(): void {
  practice.reset()
  router.push(`/practice/${packId.value}`)
}
</script>

<template>
  <div v-if="result && pack" class="result">
    <header class="hero">
      <div class="ring">
        <svg viewBox="0 0 120 120">
          <circle cx="60" cy="60" :r="54" fill="none" stroke="var(--bg-3)" stroke-width="7" />
          <circle
            cx="60"
            cy="60"
            :r="54"
            fill="none"
            stroke="var(--accent)"
            stroke-width="7"
            stroke-linecap="round"
            :stroke-dasharray="ringDash.c"
            :stroke-dashoffset="ringDash.offset"
            transform="rotate(-90 60 60)"
            class="arc"
          />
        </svg>
        <div class="ring-num">
          <span class="big">{{ Math.round(accuracy * 100) }}</span>
          <span class="small">%</span>
        </div>
      </div>

      <div class="hero-text">
        <span class="eyebrow">{{ pack.title }}</span>
        <h1>本次 {{ verdict.text }}</h1>
        <p class="line">
          答对 <b>{{ correctCount }}</b> / {{ autoTotal }} 题
          <template v-if="manualCount">（另有 {{ manualCount }} 道主观题需对照参考）</template>
        </p>
        <div class="actions">
          <button class="primary" @click="retry">再练一遍</button>
          <button class="ghost" @click="router.push('/library')">训练库</button>
          <button class="ghost" @click="router.push('/review')">去看错题</button>
        </div>
      </div>
    </header>

    <section class="list">
      <h2>逐题回顾</h2>
      <article
        v-for="(q, i) in pack.questions"
        :key="q.id"
        class="row"
        :class="{
          ok: detailMap.get(q.id)?.correct,
          ng: !detailMap.get(q.id)?.correct && !detailMap.get(q.id)?.manual,
          manual: detailMap.get(q.id)?.manual
        }"
      >
        <div class="row-head">
          <span class="no">{{ String(i + 1).padStart(2, '0') }}</span>
          <span class="mark">
            <template v-if="detailMap.get(q.id)?.manual">对照</template>
            <template v-else-if="detailMap.get(q.id)?.correct">对</template>
            <template v-else>错</template>
          </span>
          <p class="stem selectable">{{ q.stem }}</p>
        </div>
        <div class="row-body">
          <span class="kv">
            <em>你的答案</em>
            <b>{{ fmt(detailMap.get(q.id)?.given) }}</b>
          </span>
          <span class="kv">
            <em>参考</em>
            <b>{{ fmtExpected(q.answer) }}</b>
          </span>
        </div>
        <div v-if="q.explain" class="explain selectable">
          <p v-for="(ln, k) in splitExplain(q.explain)" :key="k" class="explain-line" :class="ln.tone">
            <b v-if="ln.sec" class="explain-sec">{{ ln.sec }}</b>
            <span v-if="ln.sec">{{ ln.body }}</span>
            <span v-else>{{ ln.text }}</span>
          </p>
        </div>
      </article>
    </section>
  </div>

  <div v-else class="state">
    <p>没有可显示的结果。请重新提交一次练习。</p>
    <button class="ghost" @click="router.push('/library')">回到训练库</button>
  </div>
</template>

<style scoped lang="scss">
.result {
  max-width: 940px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.hero {
  display: flex;
  align-items: center;
  gap: 30px;
  padding: 26px 28px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-xl);
  position: relative;
  overflow: hidden;

  &::after {
    content: '';
    position: absolute;
    right: -80px;
    top: -80px;
    width: 240px;
    height: 240px;
    border-radius: 50%;
    background: radial-gradient(circle, var(--glow), transparent 70%);
    pointer-events: none;
  }

  @include respond(narrow) {
    flex-direction: column;
    text-align: center;
    gap: 20px;
  }
}

.ring {
  position: relative;
  width: 132px;
  height: 132px;
  flex: none;
}

.arc {
  transition: stroke-dashoffset 900ms var(--ease-out);
}

.ring-num {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 1px;
  padding-top: 46px;

  .big {
    font-family: var(--font-serif);
    font-size: 40px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: -0.03em;
  }

  .small {
    font-size: 13px;
    color: var(--text-3);
  }
}

.hero-text {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.eyebrow {
  font-size: 10.5px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--text-3);
}

.hero-text h1 {
  font-size: 26px;
}

.line {
  font-size: 13px;
  color: var(--text-2);

  b {
    color: var(--text-1);
    font-weight: 600;
  }
}

.actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
  flex-wrap: wrap;
}

.primary {
  padding: 8px 18px;
  font-size: 12.5px;
  font-weight: 500;
  color: #fff;
  background: var(--accent-deep);
  border-radius: var(--radius-sm);
  @include pressable;

  &:hover {
    filter: brightness(1.1);
  }
}

.ghost {
  padding: 8px 15px;
  font-size: 12.5px;
  color: var(--text-2);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  @include pressable;

  &:hover {
    color: var(--text-1);
    border-color: var(--line-strong);
  }
}

.list {
  display: flex;
  flex-direction: column;
  gap: 9px;

  h2 {
    font-size: 15px;
    margin-bottom: 3px;
  }
}

.row {
  padding: 13px 16px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-left: 2px solid var(--line-strong);
  border-radius: var(--radius-md);

  &.ok {
    border-left-color: var(--good);
  }

  &.ng {
    border-left-color: var(--bad);
  }

  &.manual {
    border-left-color: var(--amber);
  }
}

.row-head {
  display: flex;
  align-items: flex-start;
  gap: 9px;
}

.no {
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--text-3);
  padding-top: 2px;
  flex: none;
}

.mark {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: var(--radius-xs);
  flex: none;
  background: var(--bg-3);
  color: var(--text-3);

  .ok & {
    background: var(--good-soft);
    color: var(--good);
  }

  .ng & {
    background: var(--bad-soft);
    color: var(--bad);
  }

  .manual & {
    background: var(--amber-soft);
    color: var(--amber);
  }
}

.stem {
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--text-1);
}

.row-body {
  display: flex;
  gap: 22px;
  margin: 8px 0 0 28px;
  flex-wrap: wrap;
}

.kv {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  font-size: 11.5px;

  em {
    font-style: normal;
    color: var(--text-3);
  }

  b {
    font-family: var(--font-mono);
    font-weight: 600;
    color: var(--text-1);
  }
}

.explain {
  margin: 9px 0 0 28px;
  font-size: 11.5px;
  line-height: 1.7;
  color: var(--text-2);
  padding-left: 10px;
  border-left: 2px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.explain-line {
  margin: 0;

  &.ok {
    color: var(--good);
  }

  &.bad {
    color: color-mix(in srgb, var(--text-2) 86%, var(--bad));
  }
}

.explain-sec {
  display: inline-block;
  margin-right: 5px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
}

.state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 70px 20px;
  color: var(--text-3);
  font-size: 13px;
}
</style>
