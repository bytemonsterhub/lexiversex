import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { AnswerMap, GradeResult, Pack } from '@shared/types'

/**
 * 当前练习会话。
 *
 * 作答即时落盘（防误关闭丢进度），但判分只在提交时做一次 ——
 * 中途显示对错会破坏训练效果。
 */
export const usePracticeStore = defineStore('practice', () => {
  const pack = ref<Pack | null>(null)
  const answers = ref<AnswerMap>({})
  const result = ref<GradeResult | null>(null)
  const loading = ref(false)
  const submitting = ref(false)
  /** 被授权闸门拦下时的说明；null 表示不是授权问题 */
  const lockMessage = ref<string | null>(null)

  let saveTimer: ReturnType<typeof setTimeout> | null = null

  /**
   * 转成能被结构化克隆的纯对象。
   * 直接把 reactive 对象丢给 ipcRenderer 会报 "An object could not be cloned"，
   * 因为 Proxy 不在可克隆类型里；数组也要复制一份，不能带响应式包装。
   */
  function plainAnswers(): AnswerMap {
    const out: AnswerMap = {}
    for (const [key, val] of Object.entries(answers.value)) {
      out[key] = Array.isArray(val) ? [...val] : val
    }
    return out
  }

  async function open(packId: string): Promise<boolean> {
    loading.value = true
    result.value = null
    answers.value = {}
    lockMessage.value = null
    try {
      const loaded = await window.api.library.get(packId)
      pack.value = loaded
      if (!loaded) return false
      await window.api.practice.start(packId)
      return true
    } catch (err) {
      pack.value = null
      // 主进程用 LICENSE_LOCKED| 前缀区分「授权拦截」与「内容包异常」
      const text = err instanceof Error ? err.message : String(err)
      const hit = /LICENSE_LOCKED\|([\s\S]+)$/.exec(text)
      if (hit) lockMessage.value = hit[1].trim()
      return false
    } finally {
      loading.value = false
    }
  }

  function setAnswer(questionId: string, value: string | string[]): void {
    answers.value = { ...answers.value, [questionId]: value }
    if (saveTimer) clearTimeout(saveTimer)
    const packId = pack.value?.id
    if (!packId) return
    saveTimer = setTimeout(() => {
      void window.api.practice.save(packId, plainAnswers())
    }, 400)
  }

  async function submit(): Promise<GradeResult | null> {
    if (!pack.value || submitting.value) return null
    submitting.value = true
    try {
      if (saveTimer) clearTimeout(saveTimer)
      const res = await window.api.practice.submit(pack.value.id, plainAnswers())
      result.value = res
      return res
    } finally {
      submitting.value = false
    }
  }

  function reset(): void {
    pack.value = null
    answers.value = {}
    result.value = null
    lockMessage.value = null
  }

  const total = computed(() => pack.value?.questions.length ?? 0)
  const answered = computed(
    () =>
      Object.values(answers.value).filter((v) =>
        Array.isArray(v) ? v.length > 0 : String(v).trim().length > 0
      ).length
  )
  const progress = computed(() => (total.value ? answered.value / total.value : 0))

  return {
    pack,
    answers,
    result,
    loading,
    submitting,
    lockMessage,
    total,
    answered,
    progress,
    open,
    setAnswer,
    submit,
    reset
  }
})
