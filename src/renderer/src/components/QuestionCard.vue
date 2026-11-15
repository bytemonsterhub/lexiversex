<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Question } from '@shared/types'
import { splitExplain } from '@shared/explain'

const props = defineProps<{
  question: Question
  index: number
  modelValue: string | string[] | undefined
  revealed: boolean
  correct?: boolean
  favorited?: boolean
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: string | string[]): void
  (e: 'toggle-favorite'): void
}>()

const picked = computed(() => {
  const v = props.modelValue
  if (Array.isArray(v)) return v
  return v ? [v] : []
})

const explainLines = computed(() => splitExplain(props.question.explain))

function isPicked(key: string): boolean {
  return picked.value.includes(key)
}

function pick(optionKey: string): void {
  if (props.revealed) return
  if (props.question.kind === 'multi') {
    const next = isPicked(optionKey)
      ? picked.value.filter((k) => k !== optionKey)
      : [...picked.value, optionKey]
    emit('update:modelValue', next)
    return
  }
  emit('update:modelValue', optionKey)
}

/** 排序题：按点击先后决定序列，再点一次撤回 */
function toggleOrder(optionKey: string): void {
  if (props.revealed) return
  const seq = picked.value
  const next = seq.includes(optionKey)
    ? seq.filter((k) => k !== optionKey)
    : [...seq, optionKey]
  emit('update:modelValue', next)
}

function onInput(e: Event): void {
  emit('update:modelValue', (e.target as HTMLInputElement).value)
}

function orderOf(key: string): number {
  return picked.value.indexOf(key) + 1
}

const expected = computed(() =>
  Array.isArray(props.question.answer) ? props.question.answer.join(' → ') : props.question.answer
)

const isChoice = computed(
  () => props.question.kind === 'single' || props.question.kind === 'multi' || props.question.kind === 'order'
)

/** 解析：交卷后自动展开；做题时想提前看，点题卡右上角「解析」 */
const showExplain = ref(false)
const explainOpen = computed(() => props.revealed || showExplain.value)
</script>

<template>
  <article class="q" :class="{ revealed, ok: revealed && correct, ng: revealed && !correct }">
    <header class="q-head">
      <span class="no">{{ String(index + 1).padStart(2, '0') }}</span>
      <span class="kind">{{ question.kind === 'short' ? '主观题' : `难度 ${question.difficulty}` }}</span>
      <button
        v-if="explainLines.length && !revealed"
        class="exp"
        :class="{ on: explainOpen }"
        :title="explainOpen ? '收起解析' : '查看解析'"
        @click="showExplain = !showExplain"
      >
        解析
      </button>
      <button class="fav" :class="{ on: favorited }" title="收藏" @click="emit('toggle-favorite')">
        <svg viewBox="0 0 24 24"><path d="M12 4.5l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4L4.2 10.2l5.4-.8z" :fill="favorited ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" /></svg>
      </button>
    </header>

    <p class="stem selectable">{{ question.stem }}</p>

    <!-- 选择题：单选 / 多选 -->
    <div v-if="isChoice && question.options" class="options" :class="{ grid: question.kind === 'order' }">
      <button
        v-for="opt in question.options"
        :key="opt.key"
        class="opt"
        :class="{
          on: isPicked(opt.key),
          multi: question.kind === 'multi',
          ordered: question.kind === 'order'
        }"
        @click="question.kind === 'order' ? toggleOrder(opt.key) : pick(opt.key)"
      >
        <span class="key">
          <template v-if="question.kind === 'order'">{{ orderOf(opt.key) || '·' }}</template>
          <template v-else>{{ opt.key }}</template>
        </span>
        <span class="txt selectable">{{ opt.text }}</span>
      </button>
    </div>

    <!-- 填空 -->
    <div v-else-if="question.kind === 'blank'" class="blank">
      <input
        type="text"
        :value="typeof modelValue === 'string' ? modelValue : ''"
        :disabled="revealed"
        placeholder="填入答案"
        spellcheck="false"
        @input="onInput"
      />
    </div>

    <!-- 主观题 -->
    <div v-else-if="question.kind === 'short'" class="blank">
      <textarea
        :value="typeof modelValue === 'string' ? modelValue : ''"
        :disabled="revealed"
        rows="4"
        placeholder="写出你的答案，提交后对照参考"
        spellcheck="false"
        @input="onInput"
      />
    </div>

    <footer v-if="revealed || (explainOpen && explainLines.length)" class="feedback">
      <div v-if="revealed" class="verdict">
        <template v-if="question.kind === 'short'">
          <span class="tag manual">对照参考</span>
        </template>
        <template v-else>
          <span class="tag" :class="correct ? 'right' : 'wrong'">{{ correct ? '答对' : '答错' }}</span>
          <span class="ans">正确答案 <b>{{ expected }}</b></span>
        </template>
      </div>
      <div v-if="explainOpen && explainLines.length" class="explain selectable">
        <p v-for="(ln, i) in explainLines" :key="i" class="explain-line" :class="ln.tone">
          <b v-if="ln.sec" class="explain-sec">{{ ln.sec }}</b>
          <span v-if="ln.sec">{{ ln.body }}</span>
          <span v-else>{{ ln.text }}</span>
        </p>
      </div>
    </footer>
  </article>
</template>

<style scoped lang="scss">
.q {
  padding: 16px 18px 18px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  transition: border-color var(--dur-base) var(--ease-out);

  &.revealed.ok {
    border-color: color-mix(in srgb, var(--good) 42%, var(--line));
  }

  &.revealed.ng {
    border-color: color-mix(in srgb, var(--bad) 42%, var(--line));
  }
}

.q-head {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 9px;
}

.no {
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 1px 6px;
  border-radius: var(--radius-xs);
}

.kind {
  font-size: 10.5px;
  color: var(--text-3);
}

.exp {
  margin-left: auto;
  height: 22px;
  padding: 0 9px;
  font-size: 11px;
  letter-spacing: 0.02em;
  color: var(--text-3);
  border: 1px solid var(--line);
  border-radius: 999px;
  transition: all var(--dur-fast) var(--ease-out);

  &:hover {
    color: var(--text-1);
    border-color: var(--accent-line);
  }

  &.on {
    color: var(--accent);
    border-color: var(--accent-line);
    background: var(--accent-soft);
  }
}

.fav {
  margin-left: 4px;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  color: var(--text-3);
  border-radius: var(--radius-xs);
  transition: all var(--dur-fast) var(--ease-out);

  svg {
    width: 15px;
    height: 15px;
  }

  &:hover {
    color: var(--amber);
    background: var(--amber-soft);
  }

  &.on {
    color: var(--amber);
  }
}

.stem {
  font-size: calc(var(--reader-size, 16px) * 0.92);
  line-height: 1.7;
  color: var(--text-1);
  margin-bottom: 12px;
}

.options {
  display: flex;
  flex-direction: column;
  gap: 7px;

  &.grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
    gap: 6px;
  }
}

.opt {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 11px;
  text-align: left;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--bg-2);
  transition: all var(--dur-fast) var(--ease-out);
  @include focus-ring;

  &:hover {
    border-color: var(--line-strong);
    background: var(--bg-3);
  }

  &.on {
    border-color: var(--accent-line);
    background: var(--accent-soft);

    .key {
      background: var(--accent);
      color: #fff;
      border-color: transparent;
    }
  }

  &.ordered .key {
    min-width: 18px;
  }
}

.key {
  flex: none;
  min-width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--text-2);
  background: var(--bg-1);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-xs);
  transition: all var(--dur-fast) var(--ease-out);
}

.txt {
  font-size: 12.5px;
  line-height: 1.62;
  color: var(--text-1);
  padding-top: 1px;
}

.blank {
  input,
  textarea {
    width: 100%;
    padding: 9px 11px;
    font-size: 12.5px;
    color: var(--text-1);
    background: var(--bg-inset);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    outline: none;
    resize: vertical;
    user-select: text;

    &::placeholder {
      color: var(--text-3);
    }

    &:focus {
      border-color: var(--accent-line);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }

    &:disabled {
      opacity: 0.75;
    }
  }
}

.feedback {
  margin-top: 13px;
  padding-top: 12px;
  border-top: 1px dashed var(--line);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.verdict {
  display: flex;
  align-items: center;
  gap: 9px;
  flex-wrap: wrap;
}

.tag {
  font-size: 10.5px;
  font-weight: 600;
  padding: 1.5px 7px;
  border-radius: var(--radius-xs);

  &.right {
    color: var(--good);
    background: var(--good-soft);
  }

  &.wrong {
    color: var(--bad);
    background: var(--bad-soft);
  }

  &.manual {
    color: var(--amber);
    background: var(--amber-soft);
  }
}

.ans {
  font-size: 11.5px;
  color: var(--text-2);

  b {
    font-family: var(--font-mono);
    color: var(--text-1);
    margin-left: 2px;
  }
}

.explain {
  font-size: 12px;
  line-height: 1.72;
  color: var(--text-2);
  padding: 10px 12px;
  background: var(--bg-2);
  border-radius: var(--radius-sm);
  border-left: 2px solid var(--accent-line);
  display: flex;
  flex-direction: column;
  gap: 6px;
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
  margin-right: 6px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
}
</style>
