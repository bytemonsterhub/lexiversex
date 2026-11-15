import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { Level, PackSummary, SkillId, StationId } from '@shared/types'
import { LEVEL_ORDER } from '@shared/types'

export type LibraryFilter = {
  level: Level | 'all'
  skill: SkillId | 'all'
  /** 星港过滤；'all' 表示跨星港看全部 */
  station: StationId | 'all'
  keyword: string
}

export const useLibraryStore = defineStore('library', () => {
  const packs = ref<PackSummary[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  const filter = ref<LibraryFilter>({ level: 'all', skill: 'all', station: 'all', keyword: '' })

  async function load(force = false): Promise<void> {
    if (loading.value) return
    if (packs.value.length > 0 && !force) return
    loading.value = true
    error.value = null
    try {
      if (force) await window.api.library.reload()
      packs.value = await window.api.library.list()
    } catch (err) {
      error.value = err instanceof Error ? err.message : String(err)
    } finally {
      loading.value = false
    }
  }

  const visible = computed(() => {
    const { level, skill, station, keyword } = filter.value
    const kw = keyword.trim().toLowerCase()
    return packs.value
      .filter((p) => (station === 'all' ? true : p.station === station))
      .filter((p) => (level === 'all' ? true : p.level === level))
      .filter((p) => (skill === 'all' ? true : p.skills.includes(skill)))
      .filter((p) =>
        kw
          ? p.title.toLowerCase().includes(kw) ||
            (p.subtitle ?? '').toLowerCase().includes(kw) ||
            p.topic.toLowerCase().includes(kw)
          : true
      )
      .sort((a, b) => {
        const li = LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)
        return li !== 0 ? li : a.title.localeCompare(b.title, 'zh-Hans-CN')
      })
  })

  const byId = computed(() => new Map(packs.value.map((p) => [p.id, p])))

  const countsByLevel = computed(() => {
    const out = new Map<Level, number>()
    for (const p of packs.value) out.set(p.level, (out.get(p.level) ?? 0) + 1)
    return out
  })

  const countsByStation = computed(() => {
    const out = new Map<StationId, number>()
    for (const p of packs.value) out.set(p.station, (out.get(p.station) ?? 0) + 1)
    return out
  })

  /**
   * 当前筛选结果里的题目总数。
   *
   * 必须跟着 visible 走 —— 头部写的是「共 N 个训练包、M 道题」，两个数字得描述同一批包。
   * 之前对全库求和，导致星港页显示「共 3 个训练包、198 道题」（198 是全库题量，
   * 考研星港其实只有 40 题）。
   */
  const totalQuestions = computed(() =>
    visible.value.reduce((sum, p) => sum + p.questionCount, 0)
  )

  return {
    packs,
    loading,
    error,
    filter,
    visible,
    byId,
    countsByLevel,
    countsByStation,
    totalQuestions,
    load
  }
})
