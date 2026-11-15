<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Passage } from '@shared/types'
import { useAudioTrack } from '@/composables/useAudioTrack'
import { VOICE_MODES, useSpeech, type SpeechSegment, type VoiceMode } from '@/composables/useSpeech'

const props = defineProps<{ passage: Passage; packId: string; showTranslationDefault?: boolean }>()

const speech = useSpeech()

/** 材料声明了录音文件 */
const hasTrack = computed(() => Boolean(props.passage.audio))

/** 有录音就交给录音播放器；文件缺失时播放器会给出加载失败提示 */
const playable = hasTrack
const audio = useAudioTrack(computed(() => props.passage.audio))

/** 对话类材料默认盲听：先听再读，是听力训练的基本顺序 */
const blind = ref(props.passage.kind === 'dialog')
const showText = ref(!blind.value)
const showTranslation = ref(false)
const voiceOpen = ref(false)

// 换包时组件可能被复用（两套卷的段落 id 都叫 p1），不重置会沿用上一段的盲听/原文状态
watch(
  () => props.passage.id,
  () => {
    blind.value = props.passage.kind === 'dialog'
    showText.value = !blind.value
    showTranslation.value = false
    voiceOpen.value = false
  }
)

const RATES = [0.75, 1, 1.25, 1.5]

/** 朗读分段：按段落切，对话带上说话人，供「男女分角色」使用 */
const segments = computed<SpeechSegment[]>(() =>
  props.passage.blocks
    .map((b) => ({ text: b.text, speaker: b.speaker }))
    .filter((s) => s.text.trim().length > 0)
)

const hasTranslation = computed(() => Boolean(props.passage.translation?.length))

// 把总字符数交给播放器，未播放时也能显示总时长
watch(
  segments,
  (list) => speech.setText(list.reduce((n, s) => n + s.text.length, 0)),
  { immediate: true }
)

// 两种音源对外暴露同一套状态，模板只写一次
const playing = computed(() => (playable.value ? audio.playing.value : speech.speaking.value))
const progress = computed(() => (playable.value ? audio.progress.value : speech.progress.value))
const duration = computed(() => (playable.value ? audio.duration.value : speech.duration.value))
const elapsed = computed(() => (playable.value ? audio.elapsed.value : speech.elapsed.value))
const rate = computed(() => (playable.value ? audio.rate.value : speech.rate.value))
const loop = computed(() => (playable.value ? audio.loop.value : speech.loop.value))
const error = computed(() => (playable.value ? audio.error.value : speech.error.value))
/** 有录音就一定可播；否则要看系统有没有语音引擎 */
const usable = computed(() => playable.value || speech.supported)

const pct = computed(() => `${(progress.value * 100).toFixed(1)}%`)

function clock(sec: number): string {
  const total = Math.max(0, Math.round(sec))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

function play(): void {
  if (playable.value) audio.toggle()
  else speech.toggle(segments.value)
}

function setRate(r: number): void {
  if (playable.value) audio.setRate(r)
  else speech.setRate(r)
}

function toggleLoop(): void {
  if (playable.value) audio.toggleLoop()
  else speech.toggleLoop()
}

/** 点进度条跳转；系统语音没有随机访问能力，只有录音模式响应 */
function onSeek(ev: MouseEvent): void {
  if (!playable.value) return
  const box = (ev.currentTarget as HTMLElement).getBoundingClientRect()
  audio.seek((ev.clientX - box.left) / Math.max(1, box.width))
}

function pickVoice(id: VoiceMode): void {
  speech.setMode(id)
  voiceOpen.value = false
}
</script>

<template>
  <article class="passage">
    <header class="p-head">
      <h2 v-if="passage.title">{{ passage.title }}</h2>
    </header>

    <div v-if="!usable" class="notice">
      这段材料没有配套录音，当前系统也没有可用的语音引擎，暂时无法播放。
    </div>

    <section v-else class="player">
      <div class="p-main">
        <button class="pp" :class="{ on: playing }" :title="playing ? '暂停' : '播放'" @click="play">
          <svg v-if="!playing" viewBox="0 0 24 24"><path d="M8.5 5.2v13.6L19 12z" fill="currentColor" /></svg>
          <svg v-else viewBox="0 0 24 24"><rect x="7" y="6.4" width="10" height="11.2" rx="1.6" fill="currentColor" /></svg>
        </button>

        <div
          class="track"
          :class="{ seekable: playable }"
          :title="playable ? '点击跳转' : undefined"
          @click="onSeek"
        >
          <div class="fill" :style="{ width: pct }">
            <span class="thumb" />
          </div>
        </div>

        <span class="time">{{ clock(elapsed) }} / {{ clock(duration) }}</span>

        <button class="loop" :class="{ on: loop }" title="循环播放" @click="toggleLoop">
          <svg viewBox="0 0 24 24">
            <path
              d="M4 9.5A4.5 4.5 0 0 1 8.5 5H17m0 0-2.6-2.4M17 5l-2.6 2.4M20 14.5A4.5 4.5 0 0 1 15.5 19H7m0 0 2.6 2.4M7 19l2.6-2.4"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
      </div>

      <div class="p-sub">
        <div class="speeds">
          <button
            v-for="r in RATES"
            :key="r"
            class="sp"
            :class="{ on: rate === r }"
            @click="setRate(r)"
          >
            {{ r }}×
          </button>
        </div>

        <!-- 真人录音只有一个声源，不做音色切换，避免给出做不到的选项 -->
        <span v-if="playable" class="v-static">真人录音</span>

        <template v-else>
          <button class="v-trigger" :class="{ on: voiceOpen }" @click="voiceOpen = !voiceOpen">
            {{ speech.currentLabel.value }}
            <svg viewBox="0 0 24 24">
              <path
                d="m7 10 5 5 5-5"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </button>
        </template>
      </div>

      <ul v-if="voiceOpen && !playable" class="v-menu">
        <li v-for="m in VOICE_MODES" :key="m.id">
          <button class="v-item" :class="{ on: speech.mode.value === m.id }" @click="pickVoice(m.id)">
            <span class="v-name">{{ m.label }}</span>
            <span class="v-hint">{{ m.hint }}</span>
          </button>
        </li>
      </ul>
    </section>

    <p v-if="error" class="notice">{{ error }}</p>

    <div v-if="blind || hasTranslation" class="p-tools">
      <button v-if="blind" class="toggle" :class="{ on: showText }" @click="showText = !showText">
        {{ showText ? '隐藏听力原文' : '显示听力原文' }}
      </button>
      <span v-if="blind && !showText" class="hint">建议先盲听两遍，再核对原文</span>

      <button
        v-if="hasTranslation && showText"
        class="toggle"
        :class="{ on: showTranslation }"
        @click="showTranslation = !showTranslation"
      >
        {{ showTranslation ? '看原文' : '看译文' }}
      </button>
    </div>

    <div v-if="blind && !showText" class="blind-card">
      <svg viewBox="0 0 24 24">
        <path
          d="M4 9v6h4l5 4V5L8 9H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
      <div>
        <h3>盲听模式</h3>
        <p>先点播放听两遍，再对照题卡作答。听完可以展开原文核对。</p>
      </div>
      <button class="reveal" @click="showText = true">展开原文</button>
    </div>

    <div v-else class="body selectable" :class="{ translated: showTranslation }">
      <template v-if="!showTranslation">
        <p v-for="(b, i) in passage.blocks" :key="i" class="para">
          <span v-if="b.label" class="lab">{{ b.label }}</span>
          <span v-if="b.speaker" class="who">{{ b.speaker }}</span>
          <span class="text">{{ b.text }}</span>
        </p>
      </template>
      <template v-else>
        <p v-for="(line, i) in passage.translation" :key="i" class="para trans">
          <span class="text">{{ line }}</span>
        </p>
      </template>
    </div>
  </article>
</template>

<style scoped lang="scss">
.passage {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.p-head {
  h2 {
    font-size: 15px;
    line-height: 1.4;
  }
}

// ---- 播放器 ---------------------------------------------------------------

.player {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px 11px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--bg-1);
}

.p-main {
  display: flex;
  align-items: center;
  gap: 12px;
}

.pp {
  width: 38px;
  height: 38px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 50%;
  color: #fff;
  background: var(--accent-deep);
  box-shadow: 0 3px 12px color-mix(in srgb, var(--accent-deep) 40%, transparent);
  transition:
    transform var(--dur-fast) var(--ease-out),
    filter var(--dur-fast) var(--ease-out);

  svg {
    width: 18px;
    height: 18px;
  }

  &:hover {
    filter: brightness(1.12);
  }

  &:active {
    transform: scale(0.95);
  }

  &.on {
    background: var(--bad);
    box-shadow: 0 3px 12px color-mix(in srgb, var(--bad) 40%, transparent);
  }
}

.track {
  position: relative;
  flex: 1;
  height: 3px;
  border-radius: 2px;
  background: var(--line);
  overflow: visible;

  // 录音可以跳转，给出可点的提示
  &.seekable {
    cursor: pointer;

    &::before {
      content: '';
      position: absolute;
      inset: -7px 0;
    }
  }
}

.v-static {
  margin-left: auto;
  font-size: 10.5px;
  letter-spacing: 0.02em;
  color: var(--text-3);
  padding: 3.5px 9px;
  border-radius: var(--radius-xs);
  border: 1px dashed var(--line);
}

.fill {
  position: relative;
  height: 100%;
  border-radius: 2px;
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--accent) 55%, transparent),
    var(--accent)
  );
  transition: width 0.12s linear;
}

.thumb {
  position: absolute;
  right: -4px;
  top: 50%;
  width: 9px;
  height: 9px;
  margin-top: -4.5px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent);
}

.time {
  flex: none;
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.02em;
  color: var(--text-3);
}

.loop {
  width: 28px;
  height: 28px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--radius-sm);
  color: var(--text-3);
  border: 1px solid var(--line);
  transition: all var(--dur-fast) var(--ease-out);

  svg {
    width: 15px;
    height: 15px;
  }

  &:hover {
    color: var(--text-1);
    border-color: var(--line-strong);
  }

  &.on {
    color: var(--accent);
    border-color: var(--accent-line);
    background: var(--accent-soft);
  }
}

.p-sub {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 9px;
  border-top: 1px dashed var(--line);
}

.speeds {
  display: flex;
  gap: 2px;
}

.sp {
  font-family: var(--font-mono);
  font-size: 10.5px;
  padding: 3px 8px;
  border-radius: var(--radius-xs);
  color: var(--text-3);
  transition: all var(--dur-fast) var(--ease-out);

  &:hover {
    color: var(--text-1);
    background: var(--bg-2);
  }

  &.on {
    color: var(--accent);
    background: var(--accent-soft);
  }
}

.v-trigger {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  font-size: 11px;
  padding: 3.5px 8px 3.5px 10px;
  border-radius: var(--radius-xs);
  color: var(--text-2);
  border: 1px solid var(--line);
  transition: all var(--dur-fast) var(--ease-out);

  svg {
    width: 12px;
    height: 12px;
    transition: transform var(--dur-fast) var(--ease-out);
  }

  &:hover {
    color: var(--text-1);
    border-color: var(--line-strong);
  }

  &.on {
    color: var(--accent);
    border-color: var(--accent-line);
    background: var(--accent-soft);

    svg {
      transform: rotate(180deg);
    }
  }
}

// 左栏是滚动容器，绝对定位的下拉会被裁掉，所以就地展开
.v-menu {
  margin-top: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--bg-2);
  box-shadow: var(--shadow-sm, 0 4px 14px rgba(0, 0, 0, 0.08));
}

.v-item {
  display: flex;
  flex-direction: column;
  gap: 1px;
  width: 100%;
  text-align: left;
  padding: 5px 8px;
  border-radius: var(--radius-xs);
  transition: background-color var(--dur-fast) var(--ease-out);

  .v-name {
    font-size: 11.5px;
    color: var(--text-1);
  }

  .v-hint {
    font-size: 9.5px;
    color: var(--text-3);
  }

  &:hover {
    background: var(--bg-1);
  }

  &.on {
    background: var(--accent-soft);

    .v-name {
      color: var(--accent);
    }
  }
}

// ---- 工具行 ---------------------------------------------------------------

.p-tools {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.toggle {
  font-size: 11px;
  padding: 3px 10px;
  border-radius: 999px;
  color: var(--text-2);
  border: 1px solid var(--line);
  transition: all var(--dur-fast) var(--ease-out);

  &:hover {
    color: var(--text-1);
    border-color: var(--line-strong);
  }

  &.on {
    color: var(--accent);
    border-color: var(--accent-line);
    background: var(--accent-soft);
  }
}

.hint {
  font-size: 10.5px;
  color: var(--text-3);
}

.blind-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 20px 18px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-lg);
  background: var(--bg-1);

  svg {
    width: 26px;
    height: 26px;
    flex: none;
    color: var(--accent);
    opacity: 0.85;
  }

  h3 {
    font-size: 13.5px;
    margin-bottom: 3px;
  }

  p {
    font-size: 11.5px;
    color: var(--text-3);
    line-height: 1.6;
  }
}

.reveal {
  flex: none;
  margin-left: auto;
  font-size: 11px;
  padding: 4px 12px;
  border-radius: var(--radius-xs);
  color: var(--text-2);
  border: 1px solid var(--line);

  &:hover {
    color: var(--text-1);
  }
}

.notice {
  font-size: 11.5px;
  color: var(--amber);
  padding: 8px 12px;
  background: var(--amber-soft);
  border-radius: var(--radius-sm);
}

.body {
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.para {
  font-size: var(--reader-size, 16px);
  line-height: 1.85;
  color: var(--text-1);
  margin: 0;

  &.trans {
    font-size: calc(var(--reader-size, 16px) * 0.86);
    line-height: 1.9;
    color: var(--text-2);
  }
}

.lab {
  display: inline-grid;
  place-items: center;
  width: 19px;
  height: 19px;
  margin-right: 8px;
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--accent);
  background: var(--accent-soft);
  border-radius: var(--radius-xs);
  vertical-align: 1px;
}

.who {
  font-weight: 600;
  color: var(--amber);
  margin-right: 6px;

  &::after {
    content: '：';
  }
}
</style>
