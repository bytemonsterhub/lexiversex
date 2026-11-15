<script setup lang="ts">
/**
 * 顶部导航。
 *
 * 取代原来的左侧栏：旧版大厅是「一整片星空 + 顶部一条导航」的形态，
 * 左侧竖栏会把画面切成两半，星空的连续感就没了。
 *
 * 大厅路由下强制深色（on-hall），因为星空永远是深的；
 * 内容页跟随用户选的主题。
 */
import { computed } from 'vue'
import { useRoute } from 'vue-router'

defineProps<{ onHall?: boolean }>()

const route = useRoute()

const items = [
  { to: '/', label: '星穹', hint: '总览' },
  { to: '/library', label: '训练库', hint: '全部内容' },
  { to: '/lexicon', label: '词网', hint: '词汇' },
  { to: '/words', label: '背词', hint: '闪卡与默写' },
  { to: '/orbit', label: '星轨', hint: '轨迹' },
  { to: '/review', label: '复盘', hint: '错题与笔记' },
  { to: '/settings', label: '设置', hint: '外观与授权' }
]

const active = computed(() => {
  const p = route.path
  if (p === '/') return '/'
  const hit = items.find((i) => i.to !== '/' && p.startsWith(i.to))
  return hit?.to ?? ''
})
</script>

<template>
  <header class="topbar" :class="{ 'on-hall': onHall }">
    <div class="brand">
      <span class="mark">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 3.2l1.9 5.4 5.4 1.9-5.4 1.9L12 17.8l-1.9-5.4L4.7 10.5l5.4-1.9z"
            fill="currentColor"
          />
          <circle cx="18.4" cy="18.2" r="1.5" fill="currentColor" opacity="0.55" />
        </svg>
      </span>
      <span class="word">语穹</span>
      <span class="latin">LEXIVERSE</span>
    </div>

    <nav class="nav">
      <RouterLink
        v-for="i in items"
        :key="i.to"
        :to="i.to"
        class="nav-item"
        :class="{ on: active === i.to }"
        :title="i.hint"
      >
        {{ i.label }}
      </RouterLink>
    </nav>

    <div class="tail">
      <slot name="tail" />
    </div>
  </header>
</template>

<style scoped lang="scss">
.topbar {
  flex: none;
  height: 50px;
  display: flex;
  align-items: center;
  gap: 26px;
  padding: 0 18px;
  background: var(--bg-1);
  border-bottom: 1px solid var(--line);
  -webkit-app-region: drag;

  &.on-hall {
    // 大厅里固定用深色，避免浅色主题把导航刷白、和星空撞在一起
    background: rgba(10, 13, 22, 0.72);
    border-bottom-color: rgba(255, 255, 255, 0.07);
    backdrop-filter: blur(12px);
  }
}

.brand {
  display: flex;
  align-items: baseline;
  gap: 6px;
  -webkit-app-region: no-drag;

  .mark {
    width: 17px;
    height: 17px;
    color: var(--accent);
    align-self: center;

    svg {
      width: 100%;
      height: 100%;
    }
  }

  .word {
    font-size: 14px;
    font-weight: 600;
    letter-spacing: 0.06em;
    color: var(--text-1);
  }

  .latin {
    font-family: var(--font-mono);
    font-size: 8px;
    letter-spacing: 0.22em;
    color: var(--text-3);
  }
}

.nav {
  display: flex;
  align-items: center;
  gap: 2px;
  -webkit-app-region: no-drag;
}

.nav-item {
  position: relative;
  padding: 5px 12px;
  font-size: 12px;
  color: var(--text-2);
  border-radius: var(--radius-xs);
  transition:
    color var(--dur-fast) var(--ease-out),
    background-color var(--dur-fast) var(--ease-out);

  &:hover {
    color: var(--text-1);
    background: var(--bg-3);
  }

  &.on {
    color: var(--text-1);
    background: var(--accent-soft);

    &::after {
      content: '';
      position: absolute;
      left: 12px;
      right: 12px;
      bottom: -14px;
      height: 2px;
      border-radius: 2px;
      background: var(--accent);
      box-shadow: 0 0 8px var(--accent);
    }
  }
}

.tail {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  -webkit-app-region: no-drag;
}

.on-hall {
  .word {
    color: #eef2ff;
  }

  .latin {
    color: rgba(238, 242, 255, 0.34);
  }

  .nav-item {
    color: rgba(238, 242, 255, 0.6);

    &:hover {
      color: #fff;
      background: rgba(255, 255, 255, 0.07);
    }

    &.on {
      color: #fff;
      background: rgba(255, 255, 255, 0.1);
    }
  }
}
</style>
