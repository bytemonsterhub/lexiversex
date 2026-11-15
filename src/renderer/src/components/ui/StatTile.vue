<script setup lang="ts">
defineProps<{
  label: string
  value: string | number
  unit?: string
  hint?: string
  tone?: 'default' | 'accent' | 'good' | 'amber'
}>()
</script>

<template>
  <div class="tile" :class="tone ?? 'default'">
    <span class="label">{{ label }}</span>
    <span class="value">
      {{ value }}<em v-if="unit">{{ unit }}</em>
    </span>
    <span v-if="hint" class="hint">{{ hint }}</span>
    <slot />
  </div>
</template>

<style scoped lang="scss">
.tile {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 15px 17px 16px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  position: relative;
  overflow: hidden;
  transition: border-color var(--dur-base) var(--ease-out);

  &:hover {
    border-color: var(--line-strong);
  }

  &::after {
    content: '';
    position: absolute;
    inset: 0 0 auto 0;
    height: 1px;
    background: linear-gradient(90deg, transparent, var(--glow), transparent);
  }
}

.label {
  font-size: 11.5px;
  color: var(--text-3);
  letter-spacing: 0.04em;
}

.value {
  font-family: var(--font-serif);
  font-size: 27px;
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.02em;
  color: var(--text-1);

  em {
    font-style: normal;
    font-family: var(--font-sans);
    font-size: 12px;
    font-weight: 500;
    color: var(--text-3);
    margin-left: 3px;
  }
}

.hint {
  font-size: 11px;
  color: var(--text-3);
}

.accent .value {
  color: var(--accent);
}

.good .value {
  color: var(--good);
}

.amber .value {
  color: var(--amber);
}
</style>
