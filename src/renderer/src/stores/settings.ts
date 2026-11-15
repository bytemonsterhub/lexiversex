import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { Settings } from '@shared/types'
import { DEFAULT_SETTINGS } from '@shared/types'

/**
 * 设置。主题与字号直接作用在 documentElement 上，
 * 因为所有组件都靠 CSS 自定义属性取色，改一个属性即全局生效。
 */
export const useSettingsStore = defineStore('settings', () => {
  const value = ref<Settings>({ ...DEFAULT_SETTINGS })
  const loaded = ref(false)

  function apply(): void {
    const root = document.documentElement
    root.dataset.theme = value.value.theme
    root.style.setProperty('--reader-size', `${value.value.fontSize}px`)
    root.style.colorScheme = value.value.theme
  }

  async function load(): Promise<void> {
    if (loaded.value) return
    try {
      value.value = await window.api.settings.get()
    } catch {
      value.value = { ...DEFAULT_SETTINGS }
    }
    loaded.value = true
    apply()
  }

  async function patch(next: Partial<Settings>): Promise<void> {
    value.value = { ...value.value, ...next }
    apply()
    // 传纯对象：ref 里的对象是 reactive Proxy，直接跨 IPC 无法结构化克隆
    await window.api.settings.save({ ...value.value })
  }

  const isDark = computed(() => value.value.theme === 'dark')

  return { value, loaded, isDark, load, patch, apply }
})
