<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { Level, SkillId, StationId } from '@shared/types'
import { LEVEL_ORDER, SKILL_LABEL } from '@shared/types'
import { PACK_STATIONS, STATION_MAP } from '@shared/stations'
import LevelBadge from '@/components/ui/LevelBadge.vue'
import { useLibraryStore } from '@/stores/library'

const router = useRouter()
const route = useRoute()
const library = useLibraryStore()
const reloading = ref(false)

const levels: (Level | 'all')[] = ['all', ...LEVEL_ORDER]
const skills: (SkillId | 'all')[] = ['all', 'vocab', 'grammar', 'listening', 'reading', 'writing', 'translation']

/** 从星港进来时只看该星港；直接点「训练库」则是跨星港的全部内容 */
const current = computed(() => {
  const id = route.params.stationId as string | undefined
  return id && STATION_MAP[id as StationId] ? STATION_MAP[id as StationId] : null
})

watch(
  () => route.params.stationId,
  (id) => {
    library.filter.station = id && STATION_MAP[id as StationId] ? (id as StationId) : 'all'
  },
  { immediate: true }
)

onMounted(async () => {
  await library.load()
})

async function reload(): Promise<void> {
  reloading.value = true
  try {
    await library.load(true)
  } finally {
    reloading.value = false
  }
}

function pct(v: number | null): string {
  return v === null ? '—' : `${Math.round(v * 100)}%`
}

function start(packId: string): void {
  router.push(`/practice/${packId}`)
}

function gotoSation(id: StationId | 'all'): void {
  router.push(id === 'all' ? '/library' : `/station/${id}`)
}

function gotoImport(): void {
  router.push('/import')
}

/** 删掉自己导入的包。内置原创包主进程会拒绝，这里只负责提示 */
async function removePack(id: string, title: string): Promise<void> {
  const yes = window.confirm(`删除「${title}」？\n\n只删本机这份，其他内容包不受影响。`)
  if (!yes) return
  const res = await window.api.library.remove(id)
  if (!res.ok) {
    window.alert(res.error ?? '删除失败')
    return
  }
  await library.load(true)
}
</script>

<template>
  <div class="library">
    <header class="head">
      <div>
        <h1 v-if="current" class="station-title" :style="{ '--c': current.color }">
          <span class="dot" />{{ current.name }}
          <em>{{ current.latin }}</em>
        </h1>
        <h1 v-else>训练库</h1>
        <p class="sub">
          <template v-if="current">{{ current.desc }} · </template>
          共 <b>{{ library.visible.length }}</b> 个训练包、<b>{{ library.totalQuestions }}</b> 道题
        </p>
      </div>
      <div class="head-actions">
        <button class="ghost" :disabled="reloading" @click="reload">
          <svg viewBox="0 0 24 24" :class="{ spin: reloading }">
            <path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          {{ reloading ? '扫描中' : '重新扫描' }}
        </button>
        <button class="import-btn" @click="gotoImport">
          <svg viewBox="0 0 24 24"><path d="M12 4v11M8 11l4 4 4-4M4 19h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
          导入材料
        </button>
      </div>
    </header>

    <div class="stations-bar">
      <button class="chip station-chip" :class="{ on: !current }" @click="gotoSation('all')">全部星港</button>
      <button
        v-for="s in PACK_STATIONS"
        :key="s.id"
        class="chip station-chip"
        :class="{ on: current?.id === s.id }"
        :style="{ '--c': s.color }"
        @click="gotoSation(s.id)"
      >
        <span class="dot" />{{ s.name }}
        <em>{{ library.countsByStation.get(s.id) ?? 0 }}</em>
      </button>
    </div>

    <div class="filters">
      <div class="group">
        <span class="group-label">难度</span>
        <div class="chips">
          <button
            v-for="lv in levels"
            :key="lv"
            class="chip"
            :class="{ on: library.filter.level === lv }"
            @click="library.filter.level = lv"
          >
            {{ lv === 'all' ? '全部' : lv }}
            <em v-if="lv !== 'all'">{{ library.countsByLevel.get(lv as Level) ?? 0 }}</em>
          </button>
        </div>
      </div>

      <div class="group">
        <span class="group-label">能力</span>
        <div class="chips">
          <button
            v-for="sk in skills"
            :key="sk"
            class="chip"
            :class="{ on: library.filter.skill === sk }"
            @click="library.filter.skill = sk"
          >
            {{ sk === 'all' ? '全部' : SKILL_LABEL[sk as SkillId] }}
          </button>
        </div>
      </div>

      <label class="search">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.7" /><path d="M16 16l4 4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
        <input v-model="library.filter.keyword" type="text" placeholder="搜索标题或主题" spellcheck="false" />
      </label>
    </div>

    <p v-if="library.error" class="error">{{ library.error }}</p>

    <div v-if="library.loading && library.packs.length === 0" class="skeleton-grid">
      <div v-for="i in 6" :key="i" class="skeleton" />
    </div>

    <div v-else-if="library.visible.length === 0" class="empty">
      <svg viewBox="0 0 24 24"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H10v16H5.5A1.5 1.5 0 0 1 4 18.5zM11 4h8v16h-8z" fill="none" stroke="currentColor" stroke-width="1.4" /></svg>
      <p>{{ library.packs.length === 0 ? '还没有内容包。把 JSON 放进数据目录的 content/ 里，再点「重新扫描」。' : '当前筛选条件下没有内容。' }}</p>
      <button class="import-btn" @click="gotoImport">导入一份材料</button>
    </div>

    <div v-else class="cards">
      <article v-for="p in library.visible" :key="p.id" class="card" @click="start(p.id)">
        <div class="card-top">
          <LevelBadge :level="p.level" />
          <span class="topic">{{ p.topic }}</span>
        </div>
        <h3>{{ p.title }}</h3>
        <p v-if="p.subtitle" class="desc">{{ p.subtitle }}</p>

        <div class="skills">
          <span v-for="s in p.skills" :key="s" class="skill">{{ SKILL_LABEL[s] }}</span>
        </div>

        <footer class="card-foot">
          <span>{{ p.questionCount }} 题 · 约 {{ p.estimatedMinutes }} 分钟</span>
          <span class="foot-right">
            <span class="acc" :class="{ none: p.bestAccuracy === null }">
              {{ p.bestAccuracy === null ? '未开始' : pct(p.bestAccuracy) }}
            </span>
            <button
              v-if="p.imported"
              class="kill"
              title="删除这个导入的卷子"
              @click.stop="removePack(p.id, p.title)"
            >
              <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" /></svg>
            </button>
          </span>
        </footer>

        <span class="go">
          <svg viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </span>
      </article>
    </div>
  </div>
</template>

<style scoped lang="scss">
.library {
  max-width: 1180px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;

  h1 {
    font-size: 27px;
    margin-bottom: 5px;
  }
}

.sub {
  font-size: 12.5px;
  color: var(--text-2);

  b {
    color: var(--text-1);
  }
}

.head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.import-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 15px;
  font-size: 12px;
  font-weight: 600;
  color: #fff;
  background: var(--accent);
  border-radius: var(--radius-sm);
  @include pressable;
  @include focus-ring;

  svg {
    width: 14px;
    height: 14px;
  }

  &:hover {
    background: var(--accent-deep);
  }
}

.foot-right {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.kill {
  width: 16px;
  height: 16px;
  display: grid;
  place-items: center;
  color: var(--text-3);
  border-radius: var(--radius-xs);
  opacity: 0;
  transition: all var(--dur-fast) var(--ease-out);

  svg {
    width: 9px;
    height: 9px;
  }

  &:hover {
    color: var(--bad);
    background: var(--bad-soft);
  }
}

.card:hover .kill {
  opacity: 1;
}

.ghost {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 13px;
  font-size: 12px;
  color: var(--text-2);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--bg-1);
  @include pressable;

  svg {
    width: 14px;
    height: 14px;

    &.spin {
      animation: spin 0.9s linear infinite;
    }
  }

  &:hover {
    color: var(--text-1);
    border-color: var(--line-strong);
  }

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.filters {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}

.station-title {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 26px;

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--c);
    box-shadow: 0 0 12px var(--c);
  }

  em {
    font-family: var(--font-mono);
    font-style: normal;
    font-size: 10px;
    letter-spacing: 0.18em;
    color: var(--text-3);
    align-self: flex-end;
    padding-bottom: 6px;
  }
}

.stations-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.station-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;

  .dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--c);
    box-shadow: 0 0 7px var(--c);
    opacity: 0.65;
  }

  &.on .dot {
    opacity: 1;
  }
}

.group {
  display: flex;
  align-items: center;
  gap: 12px;
}

.group-label {
  font-size: 11px;
  color: var(--text-3);
  width: 28px;
  flex: none;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chip {
  font-size: 11.5px;
  padding: 3.5px 10px;
  border-radius: 999px;
  color: var(--text-2);
  background: var(--bg-2);
  border: 1px solid transparent;
  transition: all var(--dur-fast) var(--ease-out);

  em {
    font-style: normal;
    font-family: var(--font-mono);
    font-size: 9.5px;
    color: var(--text-3);
    margin-left: 4px;
  }

  &:hover {
    color: var(--text-1);
    background: var(--bg-3);
  }

  &.on {
    color: var(--accent);
    background: var(--accent-soft);
    border-color: var(--accent-line);

    em {
      color: var(--accent);
      opacity: 0.7;
    }
  }
}

.search {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 11px;
  background: var(--bg-2);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  @include focus-ring;

  svg {
    width: 15px;
    height: 15px;
    color: var(--text-3);
    flex: none;
  }

  input {
    flex: 1;
    background: none;
    border: none;
    outline: none;
    font-size: 12.5px;

    &::placeholder {
      color: var(--text-3);
    }
  }
}

.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(272px, 1fr));
  gap: 13px;
}

.card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 16px 17px 14px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  cursor: pointer;
  overflow: hidden;
  @include pressable;

  &:hover {
    border-color: var(--accent-line);
    box-shadow: var(--shadow-2);
    transform: translateY(-2px);

    .go {
      opacity: 1;
      transform: translateX(0);
    }
  }

  h3 {
    font-size: 15px;
    line-height: 1.35;
    @include ellipsis(2);
  }
}

.card-top {
  display: flex;
  align-items: center;
  gap: 8px;
}

.topic {
  font-size: 10.5px;
  color: var(--text-3);
  @include ellipsis(1);
}

.desc {
  font-size: 11.5px;
  color: var(--text-2);
  @include ellipsis(2);
  min-height: 2.6em;
}

.skills {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 1px;
}

.skill {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: var(--radius-xs);
  color: var(--text-3);
  background: var(--bg-3);
}

.card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 7px;
  padding-top: 9px;
  border-top: 1px solid var(--line);
  font-size: 10.5px;
  color: var(--text-3);
}

.acc {
  font-family: var(--font-mono);
  color: var(--good);

  &.none {
    color: var(--text-3);
    font-family: var(--font-sans);
  }
}

.go {
  position: absolute;
  right: 14px;
  top: 14px;
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  color: var(--accent);
  opacity: 0;
  transform: translateX(-4px);
  transition: all var(--dur-base) var(--ease-out);

  svg {
    width: 15px;
    height: 15px;
  }
}

.skeleton-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(272px, 1fr));
  gap: 13px;
}

.skeleton {
  height: 160px;
  border-radius: var(--radius-lg);
  background: linear-gradient(100deg, var(--bg-1) 30%, var(--bg-2) 50%, var(--bg-1) 70%);
  background-size: 220% 100%;
  animation: shimmer 1.3s var(--ease-out) infinite;
}

@keyframes shimmer {
  to {
    background-position: -220% 0;
  }
}

.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 60px 20px;
  color: var(--text-3);
  font-size: 12.5px;
  text-align: center;
  border: 1px dashed var(--line);
  border-radius: var(--radius-lg);

  svg {
    width: 30px;
    height: 30px;
    opacity: 0.5;
  }
}

.error {
  font-size: 12px;
  color: var(--bad);
}
</style>
