<script setup lang="ts">
import { onMounted, ref } from 'vue'

const maximized = ref(false)

onMounted(async () => {
  maximized.value = await window.api.app.isMaximized()
})

async function toggleMaximize(): Promise<void> {
  maximized.value = await window.api.app.toggleMaximize()
}

function minimize(): void {
  void window.api.app.minimize()
}

function quit(): void {
  void window.api.app.quit()
}
</script>

<template>
  <header class="titlebar">
    <div class="brand">
      <svg class="mark" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M4 19V6.5A2.5 2.5 0 0 1 6.5 4H19v13H7.5A3.5 3.5 0 0 0 4 20.5"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
        />
        <path d="M9 9h6M9 12.5h4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
      </svg>
      <span class="wordmark">LexiVerse<em>X</em></span>
    </div>

    <div class="drag-region" />

    <div class="controls">
      <button class="ctl" title="最小化" @click="minimize">
        <svg viewBox="0 0 12 12"><path d="M2.5 6h7" stroke="currentColor" stroke-width="1.2" /></svg>
      </button>
      <button class="ctl" :title="maximized ? '还原' : '最大化'" @click="toggleMaximize">
        <svg v-if="!maximized" viewBox="0 0 12 12">
          <rect x="2.5" y="2.5" width="7" height="7" fill="none" stroke="currentColor" stroke-width="1.2" />
        </svg>
        <svg v-else viewBox="0 0 12 12">
          <rect x="2.5" y="4" width="5.5" height="5.5" fill="none" stroke="currentColor" stroke-width="1.2" />
          <path d="M4.5 4V2.5h5v5H8" fill="none" stroke="currentColor" stroke-width="1.2" />
        </svg>
      </button>
      <button class="ctl close" title="关闭" @click="quit">
        <svg viewBox="0 0 12 12">
          <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
        </svg>
      </button>
    </div>
  </header>
</template>

<style scoped lang="scss">
.titlebar {
  height: var(--titlebar-h);
  flex: 0 0 var(--titlebar-h);
  display: flex;
  align-items: center;
  gap: 12px;
  padding-left: 16px;
  background: var(--bg-0);
  border-bottom: 1px solid var(--line);
  -webkit-app-region: drag;
  position: relative;
  z-index: 40;
}

.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text-1);
}

.mark {
  width: 18px;
  height: 18px;
  color: var(--accent);
}

.wordmark {
  font-family: var(--font-serif);
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: 0.02em;

  em {
    font-style: normal;
    margin-left: 3px;
    color: var(--amber);
    font-size: 11px;
    letter-spacing: 0.14em;
    vertical-align: 2px;
  }
}

.drag-region {
  flex: 1;
  height: 100%;
}

.controls {
  display: flex;
  height: 100%;
  -webkit-app-region: no-drag;
}

.ctl {
  width: 46px;
  height: 100%;
  display: grid;
  place-items: center;
  color: var(--text-3);
  transition: background-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out);

  svg {
    width: 12px;
    height: 12px;
  }

  &:hover {
    background: var(--bg-2);
    color: var(--text-1);
  }

  &.close:hover {
    background: var(--bad);
    color: #fff;
  }
}
</style>
