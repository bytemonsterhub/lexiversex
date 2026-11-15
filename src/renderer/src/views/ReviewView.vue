<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { FavoriteItem, NoteItem, WrongItem } from '@shared/types'

type Tab = 'wrong' | 'favorite' | 'note'

const router = useRouter()
const tab = ref<Tab>('wrong')
const loading = ref(true)

const wrong = ref<WrongItem[]>([])
const favorites = ref<FavoriteItem[]>([])
const notes = ref<NoteItem[]>([])

const editing = ref<string | null>(null)
const draft = ref('')

const tabs: { id: Tab; label: string; count: number }[] = [
  { id: 'wrong', label: '错题', count: 0 },
  { id: 'favorite', label: '收藏', count: 0 },
  { id: 'note', label: '笔记', count: 0 }
]

const tabsWithCount = computed(() =>
  tabs.map((t) => ({
    ...t,
    count:
      t.id === 'wrong'
        ? wrong.value.filter((w) => !w.mastered).length
        : t.id === 'favorite'
          ? favorites.value.length
          : notes.value.length
  }))
)

async function loadAll(): Promise<void> {
  loading.value = true
  try {
    const [w, f, n] = await Promise.all([
      window.api.wrong.list(),
      window.api.favorite.list(),
      window.api.note.list()
    ])
    wrong.value = w
    favorites.value = f
    notes.value = n
  } finally {
    loading.value = false
  }
}

onMounted(loadAll)

async function toggleMastered(item: WrongItem): Promise<void> {
  await window.api.wrong.setMastered(item.questionId, !item.mastered)
  item.mastered = !item.mastered
}

async function startEdit(item: NoteItem): Promise<void> {
  editing.value = item.questionId
  draft.value = item.text
}

async function saveEdit(item: NoteItem): Promise<void> {
  await window.api.note.save(item.questionId, item.packId, draft.value)
  editing.value = null
  await loadAll()
}

async function removeFavorite(item: FavoriteItem): Promise<void> {
  await window.api.favorite.toggle(item.questionId, item.packId)
  await loadAll()
}

function goPractice(packId: string): void {
  router.push(`/practice/${packId}`)
}

function fmtDate(iso: string): string {
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()}`
}
</script>

<template>
  <div class="review">
    <header class="head">
      <div>
        <h1>复盘</h1>
        <p class="sub">错题会被自动收进来，答对一次即标记为已掌握。</p>
      </div>
    </header>

    <nav class="tabs">
      <button
        v-for="t in tabsWithCount"
        :key="t.id"
        class="tab"
        :class="{ on: tab === t.id }"
        @click="tab = t.id"
      >
        {{ t.label }}
        <em>{{ t.count }}</em>
      </button>
    </nav>

    <div v-if="loading" class="state">载入中…</div>

    <!-- 错题 -->
    <div v-else-if="tab === 'wrong'" class="list">
      <div v-if="wrong.length === 0" class="empty">还没有错题。去练一套，错题会自动出现在这里。</div>
      <article v-for="w in wrong" :key="w.questionId" class="item" :class="{ done: w.mastered }">
        <span class="badge">×{{ w.wrongCount }}</span>
        <div class="item-body">
          <p class="stem selectable">{{ w.stem }}</p>
          <div class="item-meta">
            <button class="link" @click="goPractice(w.packId)">{{ w.packTitle }}</button>
            <span>最近 {{ fmtDate(w.lastWrongAt) }}</span>
          </div>
        </div>
        <button class="mark" :class="{ ok: w.mastered }" @click="toggleMastered(w)">
          {{ w.mastered ? '已掌握' : '标记掌握' }}
        </button>
      </article>
    </div>

    <!-- 收藏 -->
    <div v-else-if="tab === 'favorite'" class="list">
      <div v-if="favorites.length === 0" class="empty">收藏夹是空的。练习时点题卡右上角的星标即可收藏。</div>
      <article v-for="f in favorites" :key="f.questionId" class="item">
        <div class="item-body">
          <p class="stem selectable">{{ f.stem }}</p>
          <div class="item-meta">
            <button class="link" @click="goPractice(f.packId)">{{ f.packTitle }}</button>
            <span>收藏于 {{ fmtDate(f.createdAt) }}</span>
          </div>
        </div>
        <button class="mark" @click="removeFavorite(f)">取消收藏</button>
      </article>
    </div>

    <!-- 笔记 -->
    <div v-else class="list">
      <div v-if="notes.length === 0" class="empty">还没有笔记。</div>
      <article v-for="n in notes" :key="n.questionId" class="item note">
        <div class="item-body">
          <p class="stem selectable">{{ n.stem }}</p>
          <div class="item-meta">
            <button class="link" @click="goPractice(n.packId)">{{ n.packTitle }}</button>
            <span>更新于 {{ fmtDate(n.updatedAt) }}</span>
          </div>

          <template v-if="editing === n.questionId">
            <textarea v-model="draft" class="editor" rows="4" spellcheck="false" />
            <div class="editor-actions">
              <button class="mark" @click="editing = null">取消</button>
              <button class="mark ok" @click="saveEdit(n)">保存</button>
            </div>
          </template>
          <p v-else class="note-text selectable" @click="startEdit(n)">{{ n.text }}</p>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped lang="scss">
.review {
  max-width: 940px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.head h1 {
  font-size: 27px;
  margin-bottom: 5px;
}

.sub {
  font-size: 12.5px;
  color: var(--text-2);
}

.tabs {
  display: flex;
  gap: 4px;
  padding: 4px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  width: fit-content;
}

.tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 14px;
  font-size: 12px;
  color: var(--text-2);
  border-radius: var(--radius-xs);
  transition: all var(--dur-fast) var(--ease-out);

  em {
    font-style: normal;
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--text-3);
  }

  &.on {
    color: var(--text-1);
    background: var(--bg-3);

    em {
      color: var(--accent);
    }
  }
}

.list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 13px 15px;
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  transition: opacity var(--dur-base) var(--ease-out);

  &.done {
    opacity: 0.55;
  }
}

.badge {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  color: var(--bad);
  background: var(--bad-soft);
  padding: 2px 6px;
  border-radius: var(--radius-xs);
  flex: none;
  margin-top: 2px;
}

.item-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.stem {
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--text-1);
  @include ellipsis(2);
}

.item-meta {
  display: flex;
  gap: 10px;
  font-size: 10.5px;
  color: var(--text-3);
}

.link {
  color: var(--accent);
  font-size: 10.5px;

  &:hover {
    text-decoration: underline;
  }
}

.mark {
  flex: none;
  font-size: 11px;
  padding: 3.5px 10px;
  border-radius: var(--radius-xs);
  color: var(--text-2);
  border: 1px solid var(--line);
  transition: all var(--dur-fast) var(--ease-out);

  &:hover {
    color: var(--text-1);
    border-color: var(--line-strong);
  }

  &.ok {
    color: var(--good);
    border-color: transparent;
    background: var(--good-soft);
  }
}

.note-text {
  font-size: 12px;
  line-height: 1.7;
  color: var(--text-2);
  padding: 9px 11px;
  background: var(--bg-2);
  border-radius: var(--radius-sm);
  border-left: 2px solid var(--amber);
  cursor: text;
  white-space: pre-wrap;
}

.editor {
  width: 100%;
  padding: 9px 11px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--text-1);
  background: var(--bg-inset);
  border: 1px solid var(--accent-line);
  border-radius: var(--radius-sm);
  outline: none;
  resize: vertical;
  user-select: text;
}

.editor-actions {
  display: flex;
  gap: 7px;
  justify-content: flex-end;
}

.empty {
  padding: 54px 20px;
  text-align: center;
  font-size: 12.5px;
  color: var(--text-3);
  border: 1px dashed var(--line);
  border-radius: var(--radius-lg);
}

.state {
  padding: 40px;
  text-align: center;
  font-size: 12.5px;
  color: var(--text-3);
}
</style>
