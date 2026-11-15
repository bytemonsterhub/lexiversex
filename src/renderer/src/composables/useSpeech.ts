/**
 * 本地语音朗读 + 播放器状态。
 *
 * 只用系统自带的 Web Speech API：不需要下载音频、不涉及任何录音版权，
 * 也天然支持离线。Windows 上一般有 Microsoft David / Zira 之类的英文音色。
 *
 * 播放器需要的「进度 / 时长 / 循环 / 变速 / 音色」在 Web Speech 上都要自己攒：
 * - 时长：按字符数估算（英文 TTS 约每秒 14.5 个字符），再按语速折算；
 * - 进度：优先用 onboundary 给出的 charIndex，做到跟读；引擎不报边界时
 *   退回按墙钟时间平滑推进，两者取大值，进度条既准确又不会卡住不动；
 * - 分角色：对话材料按说话人交替使用男声 / 女声，即使系统只有一个英文音色，
 *   也会用音高差把两个角色区分开。
 */
import { computed, onBeforeUnmount, ref } from 'vue'

/** 音色方案。roles = 对话分角色，其余为单音色 */
export type VoiceMode = 'uk' | 'us-female' | 'us-male' | 'roles'

export const VOICE_MODES: { id: VoiceMode; label: string; hint: string }[] = [
  { id: 'uk', label: '英音', hint: '英式发音，适合四级听力' },
  { id: 'us-female', label: '美音女声', hint: '美式女声，吐字清晰' },
  { id: 'us-male', label: '美音男声', hint: '美式男声，适合长对话' },
  { id: 'roles', label: '男女分角色', hint: '对话按说话人切换男女声' }
]

export interface SpeechSegment {
  text: string
  /** 说话人；roles 模式下据此决定男声还是女声 */
  speaker?: string
}

const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined

/**
 * 英文 TTS 的经验速率：每秒约 17.4 个字符，用来估算总时长。
 * 这个值是对着旧版 921 字符对话真实音频的 0:53 校准出来的，
 * 估出来的时长和真实音频基本对得上，用户不会觉得进度条在乱跳。
 */
const CHARS_PER_SECOND = 17.4

export function useSpeech() {
  const supported = Boolean(synth)
  const speaking = ref(false)
  const rate = ref(1)
  const mode = ref<VoiceMode>('us-female')
  const loop = ref(false)
  /** 0–1 播放进度 */
  const progress = ref(0)
  /** 待朗读的字符数；时长由它和语速推算，未播放时也能显示总时长 */
  const totalChars = ref(0)
  /** 最近一次播放失败的原因，界面据此提示而不是装作播完 */
  const error = ref<string | null>(null)
  const voices = ref<SpeechSynthesisVoice[]>([])

  function refreshVoices(): void {
    if (!synth) return
    voices.value = synth.getVoices()
  }

  if (synth) {
    refreshVoices()
    // Chrome 音色列表是异步填的，首次拿到的可能是空数组
    synth.onvoiceschanged = refreshVoices
  }

  function pick(pattern: RegExp, lang: string): SpeechSynthesisVoice | undefined {
    const list = voices.value
    const byLang = (v: SpeechSynthesisVoice): boolean => v.lang.toLowerCase().replace('_', '-').startsWith(lang)
    return (
      list.find((v) => pattern.test(v.name) && byLang(v)) ??
      list.find((v) => pattern.test(v.name)) ??
      list.find(byLang) ??
      list.find((v) => v.lang.toLowerCase().startsWith('en'))
    )
  }

  const femaleVoice = computed(() =>
    pick(/zira|aria|jenny|samantha|hazel|susan|libby|sonia|female/i, 'en-us')
  )
  const maleVoice = computed(() => pick(/david|mark|guy|george|ryan|daniel|male/i, 'en-us'))
  const ukVoice = computed(() => pick(/hazel|george|daniel|sonia|libby|serena|uk english/i, 'en-gb'))

  /** 系统里到底有没有英文音色。没有的话朗读会失败，界面要提前说明 */
  const hasEnglishVoice = computed(() =>
    voices.value.some((v) => v.lang.toLowerCase().replace('_', '-').startsWith('en'))
  )

  /** 估算总时长（秒），随语速变化 */
  const duration = computed(() => Math.max(1.5, totalChars.value / CHARS_PER_SECOND / rate.value))

  /** 当前方案下给某一段用的音色与音高 */
  function pickFor(seg: SpeechSegment, order: string[]): { voice?: SpeechSynthesisVoice; pitch: number } {
    if (mode.value === 'roles') {
      const key = seg.speaker || '_'
      if (!order.includes(key)) order.push(key)
      const female = order.indexOf(key) % 2 === 0
      const voice = female ? femaleVoice.value : maleVoice.value
      // 系统只有一个英文音色时，靠音高差把两个角色分开
      return { voice, pitch: female ? 1.08 : 0.8 }
    }
    if (mode.value === 'uk') return { voice: ukVoice.value ?? femaleVoice.value, pitch: 1 }
    if (mode.value === 'us-male') return { voice: maleVoice.value ?? femaleVoice.value, pitch: 0.95 }
    return { voice: femaleVoice.value, pitch: 1 }
  }

  const elapsed = computed(() => progress.value * duration.value)

  // ---- 播放状态机 ----------------------------------------------------------

  /** 每次播放自增；回调里对不上就说明已被新一轮播放取代，直接丢弃 */
  let token = 0
  /** 本轮播放的总字符数，回调里闭包使用 */
  let chars = 0
  let charsDone = 0
  let charProgress = 0
  let startAt = 0
  let timer = 0
  let loopHandle = 0
  let lastSegments: SpeechSegment[] = []

  function clearTimers(): void {
    if (timer) window.clearInterval(timer)
    if (loopHandle) window.clearTimeout(loopHandle)
    timer = 0
    loopHandle = 0
  }

  function tick(my: number): void {
    if (my !== token) return
    const clock = (performance.now() - startAt) / 1000 / Math.max(0.2, duration.value)
    // 与边界进度取大值：边界更准，墙钟保证不卡死
    progress.value = Math.min(0.995, Math.max(charProgress, clock))
  }

  function stop(): void {
    token += 1
    clearTimers()
    if (synth) synth.cancel()
    speaking.value = false
    progress.value = 0
    charProgress = 0
    charsDone = 0
  }

  /** 把待朗读文本的长度交给播放器，未播放时也能显示总时长 */
  function setText(chars: number): void {
    if (speaking.value) return
    totalChars.value = Math.max(0, Math.round(chars))
    progress.value = 0
  }

  function start(segments: SpeechSegment[]): void {
    if (!synth) return
    const list = segments
      .map((s) => ({ text: (s.text ?? '').trim(), speaker: s.speaker }))
      .filter((s) => s.text.length > 0)
    if (!list.length) return

    stop()
    const my = token
    lastSegments = list
    error.value = null
    chars = list.reduce((n, s) => n + s.text.length, 0)
    totalChars.value = chars
    charsDone = 0
    charProgress = 0
    startAt = performance.now()
    progress.value = 0
    speaking.value = true

    timer = window.setInterval(() => tick(my), 100)

    const order: string[] = []
    let i = 0

    const finish = (): void => {
      if (my !== token) return
      clearTimers()
      speaking.value = false
      progress.value = 1
      if (loop.value) {
        // 循环时留一点间隔，否则连着念会粘成一句
        loopHandle = window.setTimeout(() => {
          if (my === token) start(lastSegments)
        }, 600)
      }
    }

    /** 引擎报错时不能当成播完：进度归位、给出原因，让用户知道是环境问题 */
    const fail = (): void => {
      if (my !== token) return
      clearTimers()
      speaking.value = false
      progress.value = 0
      error.value = hasEnglishVoice.value
        ? '语音合成失败，可能是系统音频设备不可用。'
        : '系统未安装英文语音包，无法朗读。可在「设置 → 时间和语言 → 语音」中添加英文语音后重试。'
    }

    const next = (): void => {
      if (my !== token) return
      if (i >= list.length) {
        finish()
        return
      }
      const seg = list[i]
      i += 1
      const utter = new SpeechSynthesisUtterance(seg.text)
      const cfg = pickFor(seg, order)
      utter.rate = rate.value
      utter.pitch = cfg.pitch
      utter.lang = cfg.voice?.lang ?? 'en-US'
      if (cfg.voice) utter.voice = cfg.voice

      const base = charsDone
      utter.onboundary = (e) => {
        if (my !== token) return
        charProgress = Math.min(0.995, (base + e.charIndex) / Math.max(1, chars))
        progress.value = Math.max(progress.value, charProgress)
      }
      utter.onend = () => {
        if (my !== token) return
        charsDone = base + seg.text.length
        charProgress = Math.min(0.995, charsDone / Math.max(1, chars))
        next()
      }
      utter.onerror = () => {
        if (my !== token) return
        fail()
      }

      synth.speak(utter)
    }

    next()
  }

  function toggle(segments: SpeechSegment[]): void {
    if (speaking.value) stop()
    else start(segments)
  }

  function setRate(value: number): void {
    if (rate.value === value) return
    rate.value = value
    // 变速在引擎里不能中途改，正在播就从头按新语速再来一遍
    if (speaking.value) start(lastSegments)
  }

  function setMode(value: VoiceMode): void {
    if (mode.value === value) return
    mode.value = value
    if (speaking.value) start(lastSegments)
  }

  function toggleLoop(): void {
    loop.value = !loop.value
  }

  /** 播放 / 暂停一个纯文本（词条发音之类的一次性朗读） */
  function speak(text: string, nextRate?: number): void {
    if (nextRate) rate.value = nextRate
    start([{ text }])
  }

  onBeforeUnmount(stop)

  const currentLabel = computed(
    () => VOICE_MODES.find((v) => v.id === mode.value)?.label ?? '音色'
  )

  return {
    supported,
    speaking,
    rate,
    mode,
    loop,
    progress,
    duration,
    elapsed,
    error,
    currentLabel,
    hasEnglishVoice,
    voices,
    voice: femaleVoice,
    speak,
    start,
    stop,
    toggle,
    setRate,
    setMode,
    setText,
    toggleLoop
  }
}
