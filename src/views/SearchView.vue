<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Clock, Disc3, Flame, ListMusic, Loader2, Music2, Play, RefreshCw, Search, Trash2, TriangleAlert, UserRound } from 'lucide-vue-next'
import { api, type Album, type Playlist, type SearchType, type Singer, type Track } from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import PlaylistCard from '@/components/PlaylistCard.vue'
import TrackList from '@/components/TrackList.vue'
import { usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'
import { formatCount } from '@/utils/format'

const PAGE_SIZE = 30
const HISTORY_KEY = 'kg.searchHistory.v1'
const FALLBACK_HOT = ['晴天', '周杰伦', '林俊杰', '陈奕迅', '邓紫棋', '薛之谦', '毛不易', '五月天', '告白气球', '夜曲', '起风了', '孤勇者']

const TYPE_META: Record<SearchType, { label: string; unit: string }> = {
  song: { label: '单曲', unit: '首' },
  special: { label: '歌单', unit: '个' },
  singer: { label: '歌手', unit: '位' },
  album: { label: '专辑', unit: '张' },
}

const route = useRoute()
const router = useRouter()
const player = usePlayerStore()
const ui = useUiStore()

const keyword = computed(() => (typeof route.query.q === 'string' ? route.query.q.trim() : ''))
const type = computed<SearchType>(() => {
  const t = String(route.query.type || '')
  return t === 'special' || t === 'singer' || t === 'album' ? t : 'song'
})

const tracks = ref<Track[]>([])
const playlists = ref<Playlist[]>([])
const singers = ref<Singer[]>([])
const albums = ref<Album[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const loadingMore = ref(false)
const error = ref('')
const initialized = ref(false)

const hotItems = ref<Array<{ name: string; keyword: string }>>(FALLBACK_HOT.map((w) => ({ name: w, keyword: w })))
const hotLoading = ref(false)
const history = ref<string[]>([])

let controller: AbortController | null = null

const typeLabel = computed(() => TYPE_META[type.value].label)
const unit = computed(() => TYPE_META[type.value].unit)
const currentList = computed<any[]>(() => {
  if (type.value === 'song') return tracks.value
  if (type.value === 'special') return playlists.value
  if (type.value === 'singer') return singers.value
  return albums.value
})
const hasMore = computed(() => currentList.value.length < total.value && currentList.value.length > 0)

function loadHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')
    history.value = Array.isArray(raw) ? raw.filter((x) => typeof x === 'string' && x.trim()).slice(0, 10) : []
  } catch {
    history.value = []
  }
}
function pushHistory(q: string) {
  const v = q.trim()
  if (!v) return
  history.value = [v, ...history.value.filter((x) => x !== v)].slice(0, 10)
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.value))
  } catch {}
}
function clearHistory() {
  history.value = []
  try {
    localStorage.removeItem(HISTORY_KEY)
  } catch {}
}

async function loadHot() {
  hotLoading.value = true
  try {
    const r = await api.hotSearch()
    const items = (r.items || []).filter((x) => x && x.name)
    if (items.length) hotItems.value = items
  } catch {
    // 保留兜底热词
  } finally {
    hotLoading.value = false
  }
}

function resetResults() {
  tracks.value = []
  playlists.value = []
  singers.value = []
  albums.value = []
  total.value = 0
  page.value = 1
  error.value = ''
}

async function search(reset = true) {
  const q = keyword.value
  if (!q) {
    initialized.value = true
    return
  }
  if (reset) {
    controller?.abort()
    controller = new AbortController()
    loading.value = true
    error.value = ''
    page.value = 1
    pushHistory(q)
  } else {
    loadingMore.value = true
  }
  const targetPage = reset ? 1 : page.value + 1
  const targetType = type.value
  try {
    const r = await api.search(q, targetType, targetPage, PAGE_SIZE, reset ? controller?.signal : undefined)
    const nextTracks = r.tracks || []
    const nextPlaylists = r.playlists || []
    const nextSingers = r.singers || []
    const nextAlbums = r.albums || []
    if (reset) {
      tracks.value = targetType === 'song' ? nextTracks : []
      playlists.value = targetType === 'special' ? nextPlaylists : []
      singers.value = targetType === 'singer' ? nextSingers : []
      albums.value = targetType === 'album' ? nextAlbums : []
      total.value = Number(r.total) || nextTracks.length + nextPlaylists.length + nextSingers.length + nextAlbums.length
    } else if (targetType === 'song') {
      const seen = new Set(tracks.value.map((t) => t.hash))
      const merged = tracks.value.concat(nextTracks.filter((t) => !seen.has(t.hash)))
      if (!nextTracks.length) total.value = tracks.value.length
      tracks.value = merged
    } else if (targetType === 'special') {
      const seen = new Set(playlists.value.map((p) => `${p.gid}-${p.id}-${p.listid}`))
      const merged = playlists.value.concat(nextPlaylists.filter((p) => !seen.has(`${p.gid}-${p.id}-${p.listid}`)))
      if (!nextPlaylists.length) total.value = playlists.value.length
      playlists.value = merged
    } else if (targetType === 'singer') {
      const seen = new Set(singers.value.map((s) => s.id))
      const merged = singers.value.concat(nextSingers.filter((s) => !seen.has(s.id)))
      if (!nextSingers.length) total.value = singers.value.length
      singers.value = merged
    } else {
      const seen = new Set(albums.value.map((a) => a.id))
      const merged = albums.value.concat(nextAlbums.filter((a) => !seen.has(a.id)))
      if (!nextAlbums.length) total.value = albums.value.length
      albums.value = merged
    }
    page.value = targetPage
  } catch (e: any) {
    if (reset && controller?.signal.aborted) return
    if (reset) error.value = e?.message || '搜索失败，请稍后再试'
    else ui.toast(e?.message || '加载更多失败', 'error')
  } finally {
    if (reset) {
      loading.value = false
      initialized.value = true
    } else {
      loadingMore.value = false
    }
  }
}

function switchType(t: SearchType) {
  if (t === type.value) return
  router.push({ name: 'search', query: { q: keyword.value, type: t } })
}

function searchWord(word: string) {
  const q = word.trim()
  if (!q) return
  router.push({ name: 'search', query: { q, type: 'song' } })
}

function playAll() {
  if (!tracks.value.length) return
  player.playList(tracks.value, 0)
}

function albumTarget(a: Album) {
  return {
    name: 'album',
    params: { id: a.id },
    query: { name: a.name, artist: a.artist, cover: a.cover, publishTime: a.publishTime || undefined },
  }
}

let hotLoaded = false
onMounted(() => {
  loadHistory()
  if (!keyword.value && !hotLoaded) {
    hotLoaded = true
    loadHot()
  }
})

watch(
  [keyword, type],
  () => {
    if (keyword.value) search(true)
    else {
      controller?.abort()
      resetResults()
      loading.value = false
      initialized.value = true
      if (!hotLoaded) {
        hotLoaded = true
        loadHot()
      }
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <div class="page search-view">
    <!-- 未输入关键词：搜索历史 + 热搜 -->
    <template v-if="!keyword">
      <header class="page-head">
        <div>
          <h1 class="page-title">搜索</h1>
          <p class="page-sub">在顶部搜索框输入歌名、歌手、专辑或歌单名，回车就能搜</p>
        </div>
      </header>

      <section v-if="history.length" class="hot-sec">
        <div class="hot-title">
          <Clock :size="15" />
          <span>搜索历史</span>
          <button class="clear-history" type="button" title="清空搜索历史" @click="clearHistory">
            <Trash2 :size="13" />
            清空
          </button>
        </div>
        <div class="hot-words">
          <button v-for="w in history" :key="w" class="hot-word history-word" type="button" @click="searchWord(w)">{{ w }}</button>
        </div>
      </section>

      <section class="hot-sec">
        <div class="hot-title">
          <Flame :size="15" />
          <span>酷狗热搜</span>
          <Loader2 v-if="hotLoading" :size="13" class="spin hot-spin" />
          <span class="hot-sub">来自酷狗概念版实时榜单</span>
        </div>
        <div class="hot-words">
          <button v-for="(item, i) in hotItems" :key="item.name" class="hot-word" type="button" @click="searchWord(item.keyword || item.name)">
            <span v-if="i < 9" class="hot-rank" :class="{ top: i < 3 }">{{ i + 1 }}</span>
            {{ item.name }}
          </button>
        </div>
      </section>

      <div class="search-empty">
        <span class="state-icon"><Search :size="24" /></span>
        <p>搜到喜欢的歌可以直接点开播放，不登录也能试听 30 秒或免费歌曲完整版；切到「歌手」「专辑」还能按人物和唱片找歌。</p>
      </div>
    </template>

    <template v-else>
      <header class="search-head">
        <div class="sh-main">
          <p class="sh-kicker">搜索</p>
          <h1 class="page-title">
            “<span class="sh-q selectable">{{ keyword }}</span>”
          </h1>
          <p class="page-sub">
            <template v-if="initialized && !error">共找到 {{ total }} {{ unit }}{{ typeLabel }}</template>
            <template v-else-if="error">搜索出错了</template>
            <template v-else>正在搜索…</template>
          </p>
        </div>
        <div v-if="type === 'song' && tracks.length" class="page-actions">
          <button class="btn btn-primary" type="button" @click="playAll">
            <Play :size="15" fill="currentColor" :stroke-width="0" />
            播放全部
          </button>
        </div>
      </header>

      <div class="tabs" role="tablist">
        <button class="tab" :class="{ active: type === 'song' }" type="button" role="tab" @click="switchType('song')">
          <Music2 :size="15" />
          单曲
        </button>
        <button class="tab" :class="{ active: type === 'special' }" type="button" role="tab" @click="switchType('special')">
          <ListMusic :size="15" />
          歌单
        </button>
        <button class="tab" :class="{ active: type === 'singer' }" type="button" role="tab" @click="switchType('singer')">
          <UserRound :size="15" />
          歌手
        </button>
        <button class="tab" :class="{ active: type === 'album' }" type="button" role="tab" @click="switchType('album')">
          <Disc3 :size="15" />
          专辑
        </button>
      </div>

      <div v-if="error" class="state-box">
        <span class="state-icon"><TriangleAlert :size="24" /></span>
        <h3>搜索没成功</h3>
        <p class="selectable">{{ error }}</p>
        <button class="btn btn-primary" type="button" @click="search(true)">
          <RefreshCw :size="15" />
          重试
        </button>
      </div>

      <template v-else-if="loading">
        <TrackList v-if="type === 'song'" :tracks="[]" :loading="true" :skeleton-count="8" />
        <div v-else class="card-grid">
          <div v-for="n in 6" :key="n" class="sk-card">
            <div class="skeleton sk-cover" :class="{ round: type === 'singer' }" />
            <div class="skeleton sk-line" :style="{ width: `${52 + ((n * 13) % 32)}%` }" />
            <div class="skeleton sk-line sm" style="width: 38%" />
          </div>
        </div>
      </template>

      <template v-else>
        <!-- 单曲 -->
        <template v-if="type === 'song'">
          <TrackList v-if="tracks.length" :tracks="tracks" />
          <div v-if="tracks.length" class="more-wrap">
            <button v-if="hasMore" class="btn btn-ghost" type="button" :disabled="loadingMore" @click="search(false)">
              <Loader2 v-if="loadingMore" :size="15" class="spin" />
              <span v-else>加载更多</span>
            </button>
            <span class="more-hint">
              已显示 {{ tracks.length }} / {{ total }} 首<template v-if="!hasMore"> · 已经到底了</template>
            </span>
          </div>
          <div v-else class="state-box">
            <span class="state-icon"><Music2 :size="24" /></span>
            <h3>没有找到「{{ keyword }}」相关的单曲</h3>
            <p>换个关键词，或者试试切到“歌手”“专辑”找找。</p>
            <button class="btn btn-ghost" type="button" @click="switchType('singer')">去找歌手</button>
          </div>
        </template>

        <!-- 歌单 -->
        <template v-else-if="type === 'special'">
          <div v-if="playlists.length" class="pl-grid">
            <PlaylistCard v-for="p in playlists" :key="`${p.gid}-${p.id}-${p.listid}`" :playlist="p" />
          </div>
          <div v-if="playlists.length" class="more-wrap">
            <button v-if="hasMore" class="btn btn-ghost" type="button" :disabled="loadingMore" @click="search(false)">
              <Loader2 v-if="loadingMore" :size="15" class="spin" />
              <span v-else>加载更多</span>
            </button>
            <span class="more-hint">
              已显示 {{ playlists.length }} / {{ total }} 个歌单<template v-if="!hasMore"> · 已经到底了</template>
            </span>
          </div>
          <div v-else class="state-box">
            <span class="state-icon"><ListMusic :size="24" /></span>
            <h3>没有找到「{{ keyword }}」相关的歌单</h3>
            <p>换个关键词，或者切到“单曲”找找看。</p>
            <button class="btn btn-ghost" type="button" @click="switchType('song')">去找单曲</button>
          </div>
        </template>

        <!-- 歌手 -->
        <template v-else-if="type === 'singer'">
          <div v-if="singers.length" class="card-grid">
            <RouterLink v-for="s in singers" :key="s.id" class="sg-card" :to="{ name: 'artist', params: { id: s.id } }" :title="`进入 ${s.name} 的歌手页`">
              <span class="sg-avatar">
                <CoverImage :src="s.avatar" :alt="s.name" rounded="full" :icon-size="26" />
              </span>
              <span class="sg-name">{{ s.name }}</span>
              <span class="sg-sub">{{ formatCount(s.fans) }} 粉丝 · {{ s.songs || 0 }} 首歌曲</span>
              <span class="sg-go">查看歌手页</span>
            </RouterLink>
          </div>
          <div v-if="singers.length" class="more-wrap">
            <button v-if="hasMore" class="btn btn-ghost" type="button" :disabled="loadingMore" @click="search(false)">
              <Loader2 v-if="loadingMore" :size="15" class="spin" />
              <span v-else>加载更多</span>
            </button>
            <span class="more-hint">
              已显示 {{ singers.length }} / {{ total }} 位歌手<template v-if="!hasMore"> · 已经到底了</template>
            </span>
          </div>
          <div v-else class="state-box">
            <span class="state-icon"><UserRound :size="24" /></span>
            <h3>没有找到「{{ keyword }}」相关的歌手</h3>
            <p>换个关键词，或者切到“单曲”按歌名找找。</p>
            <button class="btn btn-ghost" type="button" @click="switchType('song')">去找单曲</button>
          </div>
        </template>

        <!-- 专辑 -->
        <template v-else>
          <div v-if="albums.length" class="card-grid album-grid">
            <RouterLink v-for="a in albums" :key="a.id" class="ab-card" :to="albumTarget(a)" :title="`进入专辑《${a.name}》`">
              <span class="ab-cover">
                <CoverImage :src="a.cover" :alt="a.name" rounded="md" :icon-size="26" />
              </span>
              <span class="ab-name">{{ a.name }}</span>
              <span class="ab-sub">{{ a.artist }}</span>
              <span class="ab-meta">
                <template v-if="a.publishTime">{{ a.publishTime }} · </template>{{ a.songCount || 0 }} 首
              </span>
            </RouterLink>
          </div>
          <div v-if="albums.length" class="more-wrap">
            <button v-if="hasMore" class="btn btn-ghost" type="button" :disabled="loadingMore" @click="search(false)">
              <Loader2 v-if="loadingMore" :size="15" class="spin" />
              <span v-else>加载更多</span>
            </button>
            <span class="more-hint">
              已显示 {{ albums.length }} / {{ total }} 张专辑<template v-if="!hasMore"> · 已经到底了</template>
            </span>
          </div>
          <div v-else class="state-box">
            <span class="state-icon"><Disc3 :size="24" /></span>
            <h3>没有找到「{{ keyword }}」相关的专辑</h3>
            <p>换个关键词，或者切到“单曲”按歌名找找。</p>
            <button class="btn btn-ghost" type="button" @click="switchType('song')">去找单曲</button>
          </div>
        </template>
      </template>
    </template>
  </div>
</template>

<style scoped>
.search-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 14px;
}
.sh-main {
  min-width: 0;
}
.sh-kicker {
  margin: 0 0 2px;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-3);
  letter-spacing: 0.04em;
}
.sh-q {
  color: var(--accent-text);
  overflow-wrap: anywhere;
}
.tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  border-bottom: 1px solid var(--border-soft);
  margin-bottom: 14px;
}
.tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 14px;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text-2);
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  transition: color 0.13s var(--ease), background-color 0.13s var(--ease);
  margin-bottom: -1px;
}
.tab:hover {
  color: var(--text);
  background: var(--surface-hover);
}
.tab.active {
  color: var(--accent-text);
  font-weight: 600;
}
.tab.active::after {
  content: '';
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 0;
  height: 2px;
  background: var(--accent);
  border-radius: 2px 2px 0 0;
}
.hot-sec {
  padding: 4px 0 14px;
}
.hot-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-2);
  margin-bottom: 10px;
}
.hot-sub {
  margin-left: 2px;
  font-size: 11.5px;
  font-weight: 450;
  color: var(--text-3);
}
.hot-spin {
  color: var(--text-3);
}
.clear-history {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  padding: 2px 8px;
  border-radius: 99px;
  font-size: 11.5px;
  color: var(--text-3);
  transition: color 0.13s, background-color 0.13s;
}
.clear-history:hover {
  color: var(--text);
  background: var(--surface-hover);
}
.hot-words {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.hot-word {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 14px;
  border-radius: 99px;
  font-size: 13px;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
  transition: border-color 0.13s var(--ease), color 0.13s var(--ease), background-color 0.13s var(--ease);
}
.hot-word:hover {
  border-color: var(--accent);
  color: var(--accent-text);
  background: var(--accent-softer);
}
.history-word {
  background: var(--surface-2);
}
.hot-rank {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 15px;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
.hot-rank.top {
  color: #e5484d;
}
.search-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 44px 20px 20px;
  text-align: center;
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.7;
}
.search-empty p {
  margin: 0;
  max-width: 520px;
}
.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
  gap: 14px;
}
.card-grid.album-grid {
  grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
}
.sg-card,
.ab-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 18px 12px 15px;
  border-radius: var(--radius-lg, 12px);
  background: var(--surface);
  border: 1px solid var(--border);
  color: inherit;
  transition: border-color 0.15s var(--ease), box-shadow 0.15s var(--ease), transform 0.15s var(--ease), background-color 0.15s var(--ease);
}
.sg-card:hover,
.ab-card:hover {
  border-color: var(--accent);
  background: var(--accent-softer);
  box-shadow: 0 12px 26px -18px rgba(20, 60, 140, 0.45);
  transform: translateY(-2px);
}
.sg-avatar {
  width: 88px;
  height: 88px;
  border-radius: 50%;
  overflow: hidden;
  margin-bottom: 11px;
  box-shadow: 0 8px 18px -10px rgba(10, 25, 55, 0.5);
}
.ab-card {
  align-items: flex-start;
  text-align: left;
  padding: 12px 12px 13px;
}
.ab-cover {
  width: 100%;
  aspect-ratio: 1;
  border-radius: 9px;
  overflow: hidden;
  margin-bottom: 10px;
  box-shadow: 0 10px 20px -12px rgba(10, 25, 55, 0.5);
}
.sg-name,
.ab-name {
  display: block;
  width: 100%;
  font-size: 14px;
  font-weight: 650;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ab-name {
  font-size: 13.5px;
}
.sg-sub,
.ab-sub,
.ab-meta {
  display: block;
  width: 100%;
  margin-top: 4px;
  font-size: 11.5px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ab-sub {
  color: var(--text-2);
  margin-top: 2px;
}
.sg-go {
  margin-top: 9px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--accent-text);
  opacity: 0;
  transition: opacity 0.15s;
}
.sg-card:hover .sg-go {
  opacity: 1;
}
.sk-card {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 14px;
  border-radius: 12px;
  background: var(--surface);
  border: 1px solid var(--border);
}
.sk-cover {
  width: 100%;
  aspect-ratio: 1;
  border-radius: 9px;
}
.sk-cover.round {
  width: 88px;
  height: 88px;
  border-radius: 50%;
  align-self: center;
  aspect-ratio: auto;
  margin: 4px 0 8px;
}
.sk-line {
  height: 13px;
  border-radius: 5px;
}
.sk-line.sm {
  height: 10px;
}
.more-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 18px 0 6px;
}
.more-hint {
  font-size: 12px;
  color: var(--text-3);
}
@media (max-width: 680px) {
  .search-head {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>