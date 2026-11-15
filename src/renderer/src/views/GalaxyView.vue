<script setup lang="ts">
/**
 * 星穹大厅。
 *
 * 页面本身很薄：一块 3D 场景 + 右侧星港面板 + 底部统计条。
 * 所有重活都在 GalaxyScene 里，这里只管把数据接上、把点击变成路由。
 */
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { StationId, StationProgress, Stats } from '@shared/types'
import GalaxyScene from '@/components/galaxy/GalaxyScene.vue'
import { STATIONS, STATION_MAP } from '@shared/stations'

const router = useRouter()

const progress = ref<StationProgress[]>([])
const stats = ref<Stats | null>(null)
const hovered = ref<StationId | null>(null)
const loaded = ref(false)

onMounted(async () => {
  try {
    const [p, s] = await Promise.all([window.api.library.stations(), window.api.stats.overview()])
    progress.value = p
    stats.value = s
  } finally {
    loaded.value = true
  }
})

/** 面板按星港顺序展示；词网、星轨这类功能模块也要列，否则用户以为它们不在 */
const rows = computed(() =>
  STATIONS.map((def) => {
    const p = progress.value.find((x) => x.id === def.id)
    return {
      def,
      module: def.kind === 'module',
      packCount: p?.packCount ?? 0,
      questionCount: p?.questionCount ?? 0,
      practicedPacks: p?.practicedPacks ?? 0,
      accuracy: p?.accuracy ?? null
    }
  })
)

const totalQuestions = computed(() =>
  progress.value.reduce((sum, p) => sum + p.questionCount, 0)
)

function enter(id: StationId): void {
  void router.push(STATION_MAP[id].route)
}

const hoveredDef = computed(() => (hovered.value ? STATION_MAP[hovered.value] : null))
</script>

<template>
  <div class="hall">
    <GalaxyScene class="scene" @select="enter" @hover="hovered = $event" />

    <div class="intro">
      <p class="eyebrow">SPATIAL STUDY · 沉浸式研习</p>
      <h1>把每一套题，<br />点亮成一颗<em>星</em>。</h1>
      <p class="lede">
        七个星港环绕在星图之上：四级、六级与考研星港，加上精练苍穹、模拟星港、词网与星轨。
        拖动星图旋转视角，悬停查看规模，点击任意发光点进入。
      </p>
      <p v-if="hoveredDef" class="hover-hint" :style="{ '--c': hoveredDef.color }">
        <span class="name">{{ hoveredDef.name }}</span>
        <span class="desc">{{ hoveredDef.desc }}</span>
      </p>
    </div>

    <aside class="panel">
      <header class="panel-head">
        <h2>研习站点</h2>
        <span class="count">
          {{ stats?.practicedPacks ?? 0 }}/{{ stats?.totalPacks ?? 0 }}
          <small>已开始</small>
        </span>
      </header>

      <ul class="stations">
        <li
          v-for="row in rows"
          :key="row.def.id"
          class="station"
          :class="{ hot: hovered === row.def.id }"
          :style="{ '--c': row.def.color }"
          @mouseenter="hovered = row.def.id"
          @mouseleave="hovered = null"
          @click="enter(row.def.id)"
        >
          <div class="line1">
            <span class="dot" />
            <span class="name">{{ row.def.name }}</span>
            <span class="latin">{{ row.def.latin }}</span>
            <span class="acc">
              {{ row.module ? '打开' : row.accuracy === null ? '—' : Math.round(row.accuracy * 100) + '%' }}
            </span>
          </div>
          <div class="line2">
            <template v-if="row.module">
              <span>{{ row.def.desc }}</span>
            </template>
            <template v-else>
              <span>{{ row.packCount }} 套题 · {{ row.questionCount }} 题</span>
              <span class="done">已练 {{ row.practicedPacks }} 套</span>
            </template>
          </div>
          <div v-if="!row.module" class="track">
            <div
              class="fill"
              :style="{ width: row.packCount ? `${(row.practicedPacks / row.packCount) * 100}%` : '0%' }"
            />
          </div>
        </li>
      </ul>

      <p v-if="loaded && totalQuestions === 0" class="empty">内容目录为空，请检查数据目录中的 content 文件夹。</p>
    </aside>

    <footer class="status">
      <div class="stat">
        <b>{{ totalQuestions }}</b><span>题目</span>
      </div>
      <div class="stat">
        <b>{{ stats?.totalAnswered ?? 0 }}</b><span>已答</span>
      </div>
      <div class="stat">
        <b>{{ stats?.totalCorrect ?? 0 }}</b><span>答对</span>
      </div>
      <div class="stat">
        <b>{{ Math.round((stats?.accuracy ?? 0) * 100) }}%</b><span>正确率</span>
      </div>
      <div class="stat">
        <b>{{ stats?.streakDays ?? 0 }}</b><span>连续天数</span>
      </div>
      <p class="tip">拖动旋转 · 滚轮缩放 · 点击进入</p>
    </footer>
  </div>
</template>

<style scoped lang="scss">
.hall {
  position: relative;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 1fr 292px;
  grid-template-rows: 1fr 54px;
  grid-template-areas:
    'scene panel'
    'status panel';
  background: #080b13;
  color: #e8eefc;
}

// 左侧压一层很淡的暗角，保证标题压在星点上时依然可读。
// 范围要小而柔，否则左上角那两颗星港（星轨、四级）会被一起压暗。
.hall::before {
  content: '';
  grid-area: scene;
  z-index: 1;
  pointer-events: none;
  background: radial-gradient(
    74% 56% at 0% 6%,
    rgba(8, 11, 19, 0.9) 0%,
    rgba(8, 11, 19, 0.52) 34%,
    rgba(8, 11, 19, 0) 62%
  );
}

.scene {
  grid-area: scene;
  z-index: 0;
}

.intro {
  position: absolute;
  left: 40px;
  top: 42px;
  z-index: 2;
  max-width: 286px;
  pointer-events: none;

  .eyebrow {
    font-family: var(--font-mono);
    font-size: 8.5px;
    letter-spacing: 0.28em;
    color: rgba(232, 238, 252, 0.34);
    margin-bottom: 14px;
  }

  h1 {
    font-size: 26px;
    line-height: 1.34;
    font-weight: 300;
    letter-spacing: 0.01em;
    color: #f2f6ff;

    em {
      font-style: normal;
      color: #ffd08a;
      text-shadow: 0 0 22px rgba(255, 208, 138, 0.55);
    }
  }

  .lede {
    margin-top: 13px;
    font-size: 11px;
    line-height: 1.95;
    color: rgba(232, 238, 252, 0.42);
  }

  .hover-hint {
    margin-top: 16px;
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 11.5px;

    .name {
      color: var(--c);
      font-weight: 500;
    }

    .desc {
      color: rgba(232, 238, 252, 0.46);
      font-size: 10.5px;
    }
  }
}

.panel {
  grid-area: panel;
  display: flex;
  flex-direction: column;
  padding: 16px 14px 0;
  background: rgba(12, 16, 26, 0.86);
  border-left: 1px solid rgba(255, 255, 255, 0.06);
  overflow: hidden;
}

.panel-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 0 4px 12px;

  h2 {
    font-size: 12px;
    letter-spacing: 0.1em;
    color: rgba(232, 238, 252, 0.8);
  }

  .count {
    font-family: var(--font-mono);
    font-size: 11px;
    color: rgba(232, 238, 252, 0.55);

    small {
      font-family: var(--font-sans);
      font-size: 9px;
      margin-left: 4px;
      color: rgba(232, 238, 252, 0.32);
    }
  }
}

.stations {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-bottom: 14px;
  @include hide-scrollbar;
}

.station {
  padding: 9px 11px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(255, 255, 255, 0.05);
  background: rgba(255, 255, 255, 0.018);
  cursor: pointer;
  transition:
    border-color var(--dur-fast) var(--ease-out),
    background-color var(--dur-fast) var(--ease-out),
    transform var(--dur-fast) var(--ease-out);

  &:hover,
  &.hot {
    border-color: color-mix(in srgb, var(--c) 42%, transparent);
    background: color-mix(in srgb, var(--c) 8%, transparent);
    transform: translateX(-2px);
  }

  .line1 {
    display: flex;
    align-items: center;
    gap: 7px;

    .dot {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--c);
      box-shadow: 0 0 8px var(--c);
      flex: none;
    }

    .name {
      font-size: 12px;
      color: #eef2ff;
    }

    .latin {
      font-family: var(--font-mono);
      font-size: 8px;
      letter-spacing: 0.14em;
      color: rgba(232, 238, 252, 0.3);
    }

    .acc {
      margin-left: auto;
      font-family: var(--font-mono);
      font-size: 10px;
      color: rgba(232, 238, 252, 0.5);
    }
  }

  .line2 {
    display: flex;
    justify-content: space-between;
    margin-top: 5px;
    font-size: 10px;
    color: rgba(232, 238, 252, 0.34);

    .done {
      color: rgba(232, 238, 252, 0.5);
    }
  }

  .track {
    margin-top: 7px;
    height: 2px;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.07);
    overflow: hidden;

    .fill {
      height: 100%;
      background: var(--c);
      box-shadow: 0 0 8px var(--c);
      transition: width var(--dur-slow) var(--ease-out);
    }
  }
}

.empty {
  font-size: 10.5px;
  line-height: 1.8;
  color: rgba(232, 238, 252, 0.4);
  padding: 10px 6px 16px;
}

.status {
  grid-area: status;
  display: flex;
  align-items: center;
  gap: 30px;
  padding: 0 44px;
  border-top: 1px solid rgba(255, 255, 255, 0.05);
  background: rgba(8, 11, 19, 0.72);
  backdrop-filter: blur(6px);

  .stat {
    display: flex;
    align-items: baseline;
    gap: 6px;

    b {
      font-family: var(--font-mono);
      font-size: 15px;
      font-weight: 500;
      color: #f2f6ff;
    }

    span {
      font-size: 10px;
      color: rgba(232, 238, 252, 0.34);
    }
  }

  .tip {
    margin-left: auto;
    font-size: 10px;
    letter-spacing: 0.08em;
    color: rgba(232, 238, 252, 0.26);
  }
}

@media (max-width: 1040px) {
  .intro {
    max-width: 240px;
    left: 26px;
    top: 34px;

    h1 {
      font-size: 22px;
    }

    .lede {
      display: none;
    }
  }

  .hall {
    grid-template-columns: 1fr 252px;
  }
}
</style>
