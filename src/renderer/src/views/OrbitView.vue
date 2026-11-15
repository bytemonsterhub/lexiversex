<script setup lang="ts">
/**
 * 星轨：练习留下的痕迹。
 *
 * 一张「答题量 + 正确率」的组合图是这页的核心 —— 只看柱状图看不出对错，
 * 只看正确率又会被「只做了 1 题」的日子带偏，两者叠在一起才读得准。
 */
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { RecentAttempt, Stats } from '@shared/types'
import { SKILL_LABEL } from '@shared/types'
import { STATION_MAP } from '@shared/stations'
import StatTile from '@/components/ui/StatTile.vue'

const router = useRouter()
const stats = ref<Stats | null>(null)
const recent = ref<RecentAttempt[]>([])
const loading = ref(true)

onMounted(async () => {
  try {
    const [s, r] = await Promise.all([
      window.api.stats.overview(),
      window.api.stats.recent(10)
    ])
    stats.value = s
    recent.value = r
  } finally {
    loading.value = false
  }
})

const W = 640
const H = 190
const PAD_X = 22
const PAD_TOP = 16
const PAD_BOTTOM = 28
const PLOT_W = W - PAD_X * 2
const PLOT_H = H - PAD_TOP - PAD_BOTTOM

const days = computed(() => stats.value?.last14Days ?? [])

const maxAnswered = computed(() => Math.max(1, ...days.value.map((d) => d.answered)))

/** 柱子的 x 与宽度 */
const barX = (i: number): number => PAD_X + (PLOT_W / days.value.length) * (i + 0.5)
const barW = computed(() => Math.max(6, (PLOT_W / Math.max(1, days.value.length)) * 0.42))

const bars = computed(() =>
  days.value.map((d, i) => {
    const h = d.answered ? Math.max(3, (d.answered / maxAnswered.value) * PLOT_H) : 2
    return {
      ...d,
      x: barX(i) - barW.value / 2,
      y: PAD_TOP + PLOT_H - h,
      h,
      zero: d.answered === 0
    }
  })
)

/** 正确率折线：当天没答题就没有点，折线在该处断开比连一条假线诚实 */
const line = computed(() => {
  const pts: { x: number; y: number }[] = []
  days.value.forEach((d, i) => {
    if (!d.answered) return
    const acc = d.correct / d.answered
    pts.push({ x: barX(i), y: PAD_TOP + PLOT_H - acc * PLOT_H })
  })
  return pts
})

const linePath = computed(() =>
  line.value.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
)

const activeSkills = computed(() => (stats.value?.bySkill ?? []).filter((s) => s.answered > 0))

const summary = computed(() => {
  const s = stats.value
  if (!s || s.totalAnswered === 0) return '还没有留下轨迹。做完第一套，这里就会亮起来。'
  return `已练 ${s.practicedPacks} 套、${s.totalAnswered} 道题，整体正确率 ${Math.round(s.accuracy * 100)}%。`
})

function go(packId: string): void {
  router.push(`/practice/${packId}`)
}

function fmtTime(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function stationColor(id: string): string {
  return STATION_MAP[id as keyof typeof STATION_MAP]?.color ?? 'var(--accent)'
}

function stationName(id: string): string {
  return STATION_MAP[id as keyof typeof STATION_MAP]?.name ?? id
}
</script>

<template>
  <div class="orbit">
    <header class="head">
      <div>
        <h1>星轨 <em>ORBIT</em></h1>
        <p class="sub">{{ summary }}</p>
      </div>
      <button class="cta" @click="router.push('/library')">
        继续练习
        <svg viewBox="0 0 24 24">
          <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </header>

    <section class="tiles">
      <StatTile label="累计答题" :value="stats?.totalAnswered ?? 0" unit="题" hint="含所有已提交练习" />
      <StatTile
        label="正确率"
        :value="stats ? Math.round(stats.accuracy * 100) : 0"
        unit="%"
        tone="good"
        hint="已排除主观题"
      />
      <StatTile label="连续练习" :value="stats?.streakDays ?? 0" unit="天" tone="amber" hint="今天练过就算" />
      <StatTile
        label="已练内容"
        :value="`${stats?.practicedPacks ?? 0}/${stats?.totalPacks ?? 0}`"
        hint="练过的包 / 全部"
      />
    </section>

    <section class="panel chart-panel">
      <div class="panel-head">
        <h2>近两周</h2>
        <div class="legend">
          <span class="lg bar">答题量</span>
          <span class="lg line">正确率</span>
        </div>
      </div>

      <svg v-if="!loading" class="chart" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none">
        <!-- 基准线 -->
        <line :x1="PAD_X" :x2="W - PAD_X" :y1="PAD_TOP + PLOT_H" :y2="PAD_TOP + PLOT_H" class="axis" />
        <line :x1="PAD_X" :x2="W - PAD_X" :y1="PAD_TOP + PLOT_H / 2" :y2="PAD_TOP + PLOT_H / 2" class="axis faint" />

        <g v-for="b in bars" :key="b.date">
          <rect
            :x="b.x"
            :y="b.y"
            :width="barW"
            :height="b.h"
            rx="2"
            class="bar"
            :class="{ zero: b.zero }"
          />
          <text :x="b.x + barW / 2" :y="H - 9" class="tick" text-anchor="middle">
            {{ b.date.slice(8) }}
          </text>
        </g>

        <path v-if="line.length > 1" :d="linePath" class="acc-line" />
        <circle v-for="(p, i) in line" :key="i" :cx="p.x" :cy="p.y" r="2.4" class="acc-dot" />
      </svg>

      <p v-else class="placeholder">加载中…</p>
    </section>

    <div class="grid">
      <section class="panel">
        <div class="panel-head">
          <h2>能力分布</h2>
          <span class="meta">按可判分题目统计</span>
        </div>

        <div v-if="activeSkills.length === 0" class="placeholder">还没有足够的答题记录。</div>
        <ul v-else class="skills">
          <li v-for="s in activeSkills" :key="s.skill">
            <span class="name">{{ SKILL_LABEL[s.skill] }}</span>
            <div class="track">
              <div class="fill" :style="{ width: `${s.accuracy * 100}%` }" />
            </div>
            <span class="val">{{ Math.round(s.accuracy * 100) }}%</span>
            <span class="n">{{ s.answered }} 题</span>
          </li>
        </ul>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2>最近练习</h2>
          <span class="meta">最近 10 次</span>
        </div>

        <div v-if="recent.length === 0" class="placeholder">还没有练习记录。</div>
        <ul v-else class="recent">
          <li v-for="r in recent" :key="r.id" @click="go(r.packId)">
            <span class="dot" :style="{ background: stationColor(r.station), boxShadow: `0 0 8px ${stationColor(r.station)}` }" />
            <div class="info">
              <span class="title">{{ r.packTitle }}</span>
              <span class="meta-line">{{ stationName(r.station) }} · {{ fmtTime(r.finishedAt) }}</span>
            </div>
            <span class="score" :class="{ good: r.accuracy >= 0.8 }">
              {{ r.correct }}/{{ r.total }}
            </span>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<style scoped lang="scss">
.orbit {
  max-width: 1100px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;

  h1 {
    font-size: 27px;
    display: flex;
    align-items: baseline;
    gap: 9px;
    margin-bottom: 5px;

    em {
      font-family: var(--font-mono);
      font-style: normal;
      font-size: 9px;
      letter-spacing: 0.24em;
      color: var(--text-3);
    }
  }
}

.sub {
  font-size: 12.5px;
  color: var(--text-2);
}

.cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 15px;
  font-size: 12px;
  color: #fff;
  background: var(--accent);
  border-radius: var(--radius-sm);
  @include pressable;

  svg {
    width: 14px;
    height: 14px;
  }

  &:hover {
    filter: brightness(1.08);
  }
}

.tiles {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 11px;
}

.panel {
  @include card(16px 18px);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.panel-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;

  h2 {
    font-size: 13px;
  }

  .meta {
    font-size: 10.5px;
    color: var(--text-3);
  }
}

.legend {
  display: flex;
  gap: 14px;
  font-size: 10px;
  color: var(--text-3);

  .lg {
    display: inline-flex;
    align-items: center;
    gap: 5px;

    &::before {
      content: '';
      width: 12px;
      height: 3px;
      border-radius: 2px;
    }

    &.bar::before {
      background: var(--accent);
      opacity: 0.55;
    }

    &.line::before {
      background: var(--good);
    }
  }
}

.chart {
  width: 100%;
  height: 190px;
  overflow: visible;

  .axis {
    stroke: var(--line);
    stroke-width: 1;
  }

  .axis.faint {
    stroke-dasharray: 3 5;
    opacity: 0.55;
  }

  .bar {
    fill: var(--accent);
    opacity: 0.5;

    &.zero {
      opacity: 0.14;
    }
  }

  .acc-line {
    fill: none;
    stroke: var(--good);
    stroke-width: 1.8;
    stroke-linejoin: round;
    stroke-linecap: round;
  }

  .acc-dot {
    fill: var(--good);
  }

  .tick {
    fill: var(--text-3);
    font-size: 8.5px;
    font-family: var(--font-mono);
  }
}

.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 13px;
}

.skills {
  display: flex;
  flex-direction: column;
  gap: 9px;

  li {
    display: grid;
    grid-template-columns: 42px 1fr 40px 44px;
    align-items: center;
    gap: 9px;
    font-size: 11px;
  }

  .name {
    color: var(--text-2);
  }

  .track {
    height: 4px;
    border-radius: 2px;
    background: var(--bg-3);
    overflow: hidden;
  }

  .fill {
    height: 100%;
    border-radius: 2px;
    background: var(--accent);
    transition: width var(--dur-slow) var(--ease-out);
  }

  .val {
    font-family: var(--font-mono);
    color: var(--text-1);
    text-align: right;
  }

  .n {
    font-size: 10px;
    color: var(--text-3);
    text-align: right;
  }
}

.recent {
  display: flex;
  flex-direction: column;
  gap: 2px;

  li {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 7px 8px;
    border-radius: var(--radius-xs);
    cursor: pointer;
    transition: background-color var(--dur-fast) var(--ease-out);

    &:hover {
      background: var(--bg-3);
    }
  }

  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex: none;
  }

  .info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .title {
    font-size: 11.5px;
    color: var(--text-1);
    @include ellipsis(1);
  }

  .meta-line {
    font-size: 10px;
    color: var(--text-3);
  }

  .score {
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--text-2);

    &.good {
      color: var(--good);
    }
  }
}

.placeholder {
  font-size: 12px;
  color: var(--text-3);
  padding: 18px 0;
  text-align: center;
}

@media (max-width: 900px) {
  .tiles {
    grid-template-columns: repeat(2, 1fr);
  }

  .grid {
    grid-template-columns: 1fr;
  }
}
</style>
