<script setup lang="ts">
/**
 * 校对区的一行题目。
 *
 * 真题里大量听力题只有四个选项、没有题干文字（题干在录音里），
 * 所以这里必须把选项正文也铺出来 —— 只给 A/B/C/D 四个字母，用户根本无从核对答案。
 */
import type { ParsedQuestion } from '@shared/import-parser'

const props = defineProps<{ question: ParsedQuestion }>()
const emit = defineEmits<{ (e: 'remove'): void }>()

function setBlank(e: Event): void {
  props.question.answer = (e.target as HTMLInputElement).value.trim().toUpperCase()
}
</script>

<template>
  <div class="q" :class="{ missing: !question.answer }">
    <span class="num">{{ question.number }}</span>

    <div class="main">
      <input
        v-model="question.stem"
        class="stem"
        spellcheck="false"
        :placeholder="question.options.length > 0 ? '（无题干，只有选项）' : '题干'"
      />
      <p v-if="question.options.length > 0" class="opt-line">
        <span v-for="o in question.options" :key="o.key" :class="{ hit: question.answer === o.key }">
          <b>{{ o.key }}</b>{{ o.text }}
        </span>
      </p>
    </div>

    <div v-if="question.options.length > 0" class="keys">
      <button
        v-for="o in question.options"
        :key="o.key"
        :class="{ on: question.answer === o.key }"
        :title="o.text"
        @click="question.answer = o.key"
      >
        {{ o.key }}
      </button>
    </div>
    <input
      v-else
      :value="question.answer ?? ''"
      class="blank"
      placeholder="答案"
      spellcheck="false"
      @input="setBlank"
    />

    <button class="del" title="删除这道题" @click="emit('remove')">
      <svg viewBox="0 0 24 24">
        <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      </svg>
    </button>
  </div>
</template>

<style scoped lang="scss">
.q {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 7px 12px 7px 15px;
  border-bottom: 1px solid var(--line);

  &:last-child {
    border-bottom: none;
  }

  &:hover {
    background: var(--bg-2);

    .del {
      opacity: 1;
    }
  }

  &.missing {
    background: var(--amber-soft);

    .num {
      color: var(--amber);
    }
  }
}

.num {
  width: 24px;
  flex: none;
  padding-top: 4px;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-3);
  text-align: right;
}

.main {
  flex: 1;
  min-width: 0;
  padding-top: 1px;
}

.stem {
  width: 100%;
  padding: 3px 6px;
  font-size: 12px;
  color: var(--text-1);
  background: none;
  border: 1px solid transparent;
  border-radius: var(--radius-xs);
  @include focus-ring;

  &::placeholder {
    color: var(--text-3);
  }

  &:hover {
    border-color: var(--line);
  }
}

.opt-line {
  display: flex;
  flex-wrap: wrap;
  gap: 1px 14px;
  margin: 1px 0 2px;
  padding: 0 6px;
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--text-3);

  span {
    max-width: 100%;
    @include ellipsis(1);
  }

  b {
    margin-right: 4px;
    font-family: var(--font-mono);
    font-size: 9.5px;
    font-weight: 500;
    color: var(--text-3);
  }

  .hit {
    color: var(--good);

    b {
      color: var(--good);
    }
  }
}

.keys {
  display: flex;
  gap: 3px;
  flex: none;
  padding-top: 2px;

  button {
    width: 22px;
    height: 22px;
    font-family: var(--font-mono);
    font-size: 10.5px;
    color: var(--text-3);
    background: var(--bg-3);
    border-radius: var(--radius-xs);
    @include pressable;

    &:hover {
      color: var(--text-1);
    }

    &.on {
      color: #fff;
      background: var(--good);
      font-weight: 700;
    }
  }
}

.blank {
  width: 76px;
  flex: none;
  margin-top: 2px;
  padding: 3px 7px;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-1);
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: var(--radius-xs);
  @include focus-ring;
}

.del {
  flex: none;
  width: 20px;
  height: 20px;
  margin-top: 3px;
  display: grid;
  place-items: center;
  color: var(--text-3);
  border-radius: var(--radius-xs);
  opacity: 0;
  transition: all var(--dur-fast) var(--ease-out);

  svg {
    width: 11px;
    height: 11px;
  }

  &:hover {
    color: var(--bad);
    background: var(--bad-soft);
  }
}
</style>
