<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import AppTopBar from '@/components/AppTopBar.vue'
import TitleBar from '@/components/TitleBar.vue'
import { useLibraryStore } from '@/stores/library'
import { useSettingsStore } from '@/stores/settings'

const route = useRoute()
const settings = useSettingsStore()
const library = useLibraryStore()

/** 内容贴边铺满，不套内容页的内边距 */
const flush = computed(() => Boolean(route.meta.flush))
/** 大厅：外壳强制深色 */
const hall = computed(() => Boolean(route.meta.hall))
/** 练习页自带走开，连顶部导航都不要 */
const bare = computed(() => Boolean(route.meta.bare))

onMounted(async () => {
  await settings.load()
  await library.load()
})
</script>

<template>
  <div class="shell" :class="{ hall }">
    <TitleBar />
    <AppTopBar v-if="!bare" class="topbar" :on-hall="hall" />

    <main class="main" :class="{ flush, bare }">
      <!--
        这里刻意不给 RouterView 套 Transition。
        用 mode="out-in" 时新组件要等旧组件离场动画结束才挂载，而离场依赖
        transitionend；窗口被节流或掉帧时这个事件不一定来，Vue 的 duration
        兜底也压不住整条链路，结果就是旧页面已经淡出、新页面永不出现（白屏）。
        页面切换本身也不需要动画，去掉之后切换是瞬时的，但没有卡死的可能。
      -->
      <RouterView v-slot="{ Component }">
        <component :is="Component" />
      </RouterView>
    </main>
  </div>
</template>

<style scoped lang="scss">
.shell {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg-0);

  &.hall {
    background: #080b13;
  }
}

.main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 26px 34px 44px;

  &.flush {
    padding: 0;
    overflow: hidden;
    display: flex;
  }

  &.bare {
    padding: 0;
    overflow: hidden;
    display: flex;
  }
}
</style>
