<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { AppInfo } from '@shared/types'
import { useSettingsStore } from '@/stores/settings'

const settings = useSettingsStore()
const info = ref<AppInfo | null>(null)

onMounted(async () => {
  info.value = await window.api.app.info()
})

async function setTheme(theme: 'dark' | 'light'): Promise<void> {
  await settings.patch({ theme })
}

async function setFontSize(size: number): Promise<void> {
  await settings.patch({ fontSize: size })
}

function openData(): void {
  void window.api.app.openDataDir()
}

function toggleTranslation(): void {
  void settings.patch({ showTranslation: !settings.value.showTranslation })
}
</script>

<template>
  <div class="settings">
    <header class="head">
      <h1>设置</h1>
      <p class="sub">改动即时生效，不用重启。</p>
    </header>

    <section class="block">
      <div class="block-head">
        <h2>外观</h2>
        <span>深色适合长时间阅读</span>
      </div>
      <div class="row">
        <span class="label">主题</span>
        <div class="seg">
          <button :class="{ on: settings.value.theme === 'dark' }" @click="setTheme('dark')">深色</button>
          <button :class="{ on: settings.value.theme === 'light' }" @click="setTheme('light')">浅色</button>
        </div>
      </div>
      <div class="row">
        <span class="label">正文字号</span>
        <div class="size-row">
          <input
            type="range"
            min="13"
            max="22"
            step="1"
            :value="settings.value.fontSize"
            @input="setFontSize(Number(($event.target as HTMLInputElement).value))"
          />
          <span class="size-num">{{ settings.value.fontSize }} px</span>
        </div>
      </div>
    </section>

    <section class="block">
      <div class="block-head">
        <h2>阅读</h2>
      </div>
      <div class="row">
        <span class="label">默认显示译文</span>
        <button class="switch" :class="{ on: settings.value.showTranslation }" @click="toggleTranslation">
          <span class="knob" />
        </button>
      </div>
    </section>

    <section class="block">
      <div class="block-head">
        <h2>数据</h2>
        <span>答题记录、错题、笔记都在这个目录里</span>
      </div>
      <div class="row">
        <span class="label">数据目录</span>
        <div class="path-row">
          <code>{{ info?.dataDir ?? '…' }}</code>
          <button class="ghost" @click="openData">打开</button>
        </div>
      </div>
    </section>

    <section class="block about">
      <div class="block-head">
        <h2>关于</h2>
      </div>
      <div class="about-grid">
        <span>版本</span><b>{{ info?.version ?? '—' }}</b>
        <span>Electron</span><b>{{ info?.electron ?? '—' }}</b>
        <span>Chromium</span><b>{{ info?.chrome ?? '—' }}</b>
        <span>Node</span><b>{{ info?.node ?? '—' }}</b>
      </div>
      <p class="fineprint">
        软件完全免费，没有内购、不锁功能、不收集个人信息。程序只提供工具，不内置任何第三方试题；
        你自己导入的材料，其著作权归原权利人，请仅限个人学习使用。
      </p>
    </section>
  </div>
</template>

<style scoped lang="scss">
.settings {
  max-width: 780px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.head h1 {
  font-size: 27px;
  margin-bottom: 5px;
}

.sub {
  font-size: 12.5px;
  color: var(--text-2);
}

.block {
  @include card(18px 20px);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.block-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 14px;

  h2 {
    font-size: 14px;
  }

  span {
    font-size: 11px;
    color: var(--text-3);
  }
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}

.label {
  font-size: 12.5px;
  color: var(--text-2);
}

.seg {
  display: flex;
  gap: 3px;
  padding: 3px;
  background: var(--bg-3);
  border-radius: var(--radius-sm);

  button {
    padding: 4px 14px;
    font-size: 11.5px;
    color: var(--text-2);
    border-radius: var(--radius-xs);
    transition: all var(--dur-fast) var(--ease-out);

    &.on {
      color: var(--text-1);
      background: var(--bg-1);
      box-shadow: var(--shadow-1);
    }
  }
}

.size-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

input[type='range'] {
  width: 180px;
  accent-color: var(--accent);
}

.size-num {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-3);
  width: 44px;
}

.switch {
  width: 38px;
  height: 21px;
  border-radius: 999px;
  background: var(--bg-3);
  border: 1px solid var(--line);
  position: relative;
  transition: all var(--dur-base) var(--ease-out);

  .knob {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    background: var(--text-3);
    transition: all var(--dur-base) var(--ease-spring);
  }

  &.on {
    background: var(--accent-soft);
    border-color: var(--accent-line);

    .knob {
      left: 19px;
      background: var(--accent);
    }
  }
}

.path-row {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  flex: 1;
  justify-content: flex-end;

  code {
    font-family: var(--font-mono);
    font-size: 10.5px;
    color: var(--text-3);
    background: var(--bg-inset);
    padding: 4px 8px;
    border-radius: var(--radius-xs);
    @include ellipsis(1);
    max-width: 400px;
    direction: rtl;
    text-align: left;
  }
}

.ghost {
  flex: none;
  padding: 4px 12px;
  font-size: 11.5px;
  color: var(--text-2);
  border: 1px solid var(--line);
  border-radius: var(--radius-xs);
  transition: all var(--dur-fast) var(--ease-out);

  &:hover {
    color: var(--text-1);
    border-color: var(--line-strong);
  }
}

.about-grid {
  display: grid;
  grid-template-columns: 90px 1fr;
  gap: 7px 14px;
  font-size: 12px;

  span {
    color: var(--text-3);
  }

  b {
    font-family: var(--font-mono);
    font-weight: 500;
    color: var(--text-2);
  }
}

.fineprint {
  font-size: 10.5px;
  color: var(--text-3);
  padding-top: 10px;
  border-top: 1px dashed var(--line);
  line-height: 1.7;
}
</style>
