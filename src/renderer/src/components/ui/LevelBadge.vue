<script setup lang="ts">
import type { Level } from '@shared/types'

defineProps<{ level: Level; size?: 'sm' | 'md' }>()
</script>

<template>
  <span class="badge" :class="[`lv-${level.toLowerCase()}`, size ?? 'md']">{{ level }}</span>
</template>

<style scoped lang="scss">
.badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-weight: 600;
  letter-spacing: 0.06em;
  border-radius: var(--radius-xs);
  border: 1px solid currentColor;
  opacity: 0.92;
  flex: none;

  &.md {
    font-size: 10.5px;
    padding: 1.5px 6px;
  }

  &.sm {
    font-size: 9.5px;
    padding: 0.5px 4.5px;
  }
}

.lv-a1 {
  color: var(--good);
  background: var(--good-soft);
}

.lv-a2 {
  color: var(--accent);
  background: var(--accent-soft);
}

.lv-b1 {
  color: var(--accent-deep);
  background: var(--accent-soft);
}

.lv-b2 {
  color: var(--amber);
  background: var(--amber-soft);
}

.lv-c1 {
  color: var(--bad);
  background: var(--bad-soft);
}
</style>
