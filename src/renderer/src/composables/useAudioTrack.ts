/**
 * 真实录音播放器。
 *
 * 内置听力包带的是 ShareAmerica 的真人录音（公有领域），
 * 相比系统语音有两个不可替代的好处：时长是真实的、进度条能拖动。
 *
 * 音频经自定义协议 `lexi-audio://` 读取（见 src/main/media.ts），
 * 主进程实现了 Range，所以 seek 不会退回从头播。
 */
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'

export interface AudioTrack {
  playing: Ref<boolean>
  /** 0–1 */
  progress: Ref<number>
  /** 已经过的秒数 */
  elapsed: Ref<number>
  duration: Ref<number>
  rate: Ref<number>
  loop: Ref<boolean>
  error: Ref<string>
  toggle: () => void
  seek: (ratio: number) => void
  setRate: (r: number) => void
  toggleLoop: () => void
}

export function useAudioTrack(name: Ref<string | undefined>): AudioTrack {
  const el = new Audio()
  el.preload = 'metadata'

  const playing = ref(false)
  const elapsed = ref(0)
  const duration = ref(0)
  const rate = ref(1)
  const loop = ref(false)
  const error = ref('')

  const progress = computed(() => (duration.value > 0 ? elapsed.value / duration.value : 0))

  const sync = (): void => {
    elapsed.value = Number.isFinite(el.currentTime) ? el.currentTime : 0
    duration.value = Number.isFinite(el.duration) ? el.duration : 0
  }

  el.addEventListener('loadedmetadata', sync)
  el.addEventListener('durationchange', sync)
  el.addEventListener('timeupdate', sync)
  el.addEventListener('play', () => {
    playing.value = true
  })
  el.addEventListener('pause', () => {
    playing.value = false
  })
  el.addEventListener('ended', () => {
    if (!loop.value) playing.value = false
  })
  el.addEventListener('error', () => {
    playing.value = false
    error.value = '音频加载失败：录音文件不在本地。把音频放进数据目录的 audio 文件夹后重试。'
  })

  // 换材料时重置，否则会沿用上一段录音的进度和时长
  let seq = 0
  watch(
    name,
    (next) => {
      el.pause()
      playing.value = false
      elapsed.value = 0
      duration.value = 0
      error.value = ''
      if (next) {
        // 带一个递增参数：同一文件名在「先失败、后下载完成」的场景里重新加载时，
        // Chromium 会复用上次的失败结果，换 URL 才能真的重读文件
        seq += 1
        el.src = `lexi-audio://f/${next}${seq > 1 ? `?r=${seq}` : ''}`
      } else {
        el.removeAttribute('src')
      }
    },
    { immediate: true }
  )

  watch(rate, (r) => {
    el.playbackRate = r
  })
  watch(loop, (v) => {
    el.loop = v
  })

  function toggle(): void {
    if (!name.value) return
    error.value = ''
    if (el.paused) {
      void el.play().catch((err: unknown) => {
        playing.value = false
        error.value = `无法播放：${err instanceof Error ? err.message : String(err)}`
      })
    } else {
      el.pause()
    }
  }

  function seek(ratio: number): void {
    if (!Number.isFinite(el.duration)) return
    const r = Math.min(1, Math.max(0, ratio))
    el.currentTime = r * el.duration
    elapsed.value = el.currentTime
  }

  function setRate(r: number): void {
    rate.value = r
  }

  function toggleLoop(): void {
    loop.value = !loop.value
  }

  onBeforeUnmount(() => {
    el.pause()
    el.removeAttribute('src')
    el.load()
  })

  return { playing, progress, elapsed, duration, rate, loop, error, toggle, seek, setRate, toggleLoop }
}
