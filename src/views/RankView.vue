<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronLeft, Headphones, Loader2, Play, RefreshCw, TriangleAlert } from 'lucide-vue-next'
import { api, type Rank, type Track } from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import TrackList from '@/components/TrackList.vue'
import { formatCount } from '@/utils/format'
import { usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'

const PAGE_SIZE = 100

const route = useRoute()
const router = useRouter()
const player = usePlayerStore()
const ui = useUiStore()

const rankId = computed(() => String(route.params.id || ''))
const info = ref<Rank | null>(null)
const tracks = ref<Track[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(true)
const loadingMore = ref(false)
const error = ref('')

const hasMore = computed(() => tracks.value.length < total.value)

async function load() {
  if (!rankId.value) return
  loading.value = true
  error.value = ''
  page.value = 1
  try {
    const r = await api.rank(rankId.value, 1, PAGE_SIZE)
    info.value = r.info
    tracks.value = r.tracks || []
    total.value = Number(r.total) || tracks.value.length
    if (!player.playing) document.title = `${r.info?.name || '排行榜'} · 概念播放器`
  } catch (e: any) {
    error.value = e?.message || '加载榜单失败'
  } finally {
    loading.value = false
  }
}

async function loadMore() {
  if (loadingMore.value || !hasMore.value || !info.value) return
  loadingMore.value = true
  try {
    const nextPage = page.value + 1
    const r = await api.rank(rankId.value, nextPage, PAGE_SIZE)
    const seen = new Set(tracks.value.map((t) => t.hash))
    const fresh = (r.tracks || []).filter((t) => !seen.has(t.hash))
    tracks.value = tracks.value.concat(fresh)
    page.value = nextPage
    total.value = Number(r.total) || total.value
    if (!fresh.length && tracks.value.length < total.value) {
      // 上游没返回新的歌曲，避免一直点“加载更多”
      total.value = tracks.value.length
      ui.toast('榜单已经到底了', 'info', 1800)
    }
  } catch (e: any) {
    ui.toast(e?.message || '加载更多失败，请稍后再试', 'error')
  } finally {
    loadingMore.value = false
  }
}

function playAll() {
  if (!tracks.value.length) {
    ui.toast('这个榜单里暂时没有可播放的歌曲', 'info')
    return
  }
  player.playList(tracks.value, 0)
}

function goBack() {
  if (window.history.length > 1) router.back()
  else router.push('/ranks')
}

onMounted(load)
</script>

<template>
  <div class="page rank-view">
    <button class="back-link" type="button" @click="goBack">
      <ChevronLeft :size="15" />
      排行榜
    </button>

    <div v-if="error && !info" class="state-box">
      <span class="state-icon"><TriangleAlert :size="24" /></span>
      <h3>榜单没能打开</h3>
      <p class="selectable">{{ error }}</p>
      <button class="btn btn-primary" type="button" @click="load">
        <RefreshCw :size="15" />
        重新加载
      </button>
    </div>

    <template v-else>
      <header class="rk-head">
        <div class="rk-cover">
          <div v-if="loading && !info" class="skeleton rk-cover-sk" />
          <CoverImage v-else :src="info?.cover || ''" :alt="info?.name || '榜单封面'" rounded="lg" :icon-size="40" />
        </div>
        <div class="rk-body">
          <span class="rk-kicker">排行榜<template v-if="info?.frequency"> · {{ info.frequency }}</template></span>
          <h1 class="rk-title selectable">{{ info?.name || '排行榜' }}</h1>
          <div v-if="info" class="rk-meta">
            <span v-if="info.playCount > 0" class="rk-meta-item">
              <Headphones :size="13" />
              <span class="tabular">{{ formatCount(info.playCount) }} 次播放</span>
            </span>
            <span class="rk-meta-item">
              <span class="tabular">共 {{ total || tracks.length }} 首</span>
            </span>
          </div>
          <p v-if="info?.intro" class="rk-intro clamp-2 selectable" :title="info.intro">{{ info.intro }}</p>
          <div class="rk-actions">
            <button class="btn btn-primary btn-lg" type="button" :disabled="loading || !tracks.length" @click="playAll">
              <Play :size="16" fill="currentColor" :stroke-width="0" />
              播放全部
            </button>
          </div>
        </div>
      </header>

      <section class="rk-list">
        <TrackList :tracks="tracks" :loading="loading" :skeleton-count="12" />
        <div v-if="!loading && tracks.length && hasMore" class="more-wrap">
          <button class="btn btn-ghost" type="button" :disabled="loadingMore" @click="loadMore">
            <Loader2 v-if="loadingMore" :size="15" class="spin" />
            <span v-else>加载更多</span>
          </button>
          <span class="more-hint">已显示 {{ tracks.length }} / {{ total }} 首</span>
        </div>
        <div v-else-if="!loading && tracks.length" class="more-wrap">
          <span class="more-hint">已显示全部 {{ tracks.length }} 首</span>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.rk-head {
  display: flex;
  align-items: flex-start;
  gap: 24px;
  padding-bottom: 22px;
  margin-bottom: 8px;
  border-bottom: 1px solid var(--border-soft);
}
.rk-cover {
  width: 176px;
  height: 176px;
  flex: none;
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--cover-shadow);
  background: var(--surface-3);
}
.rk-cover-sk {
  width: 100%;
  height: 100%;
  border-radius: 0;
}
.rk-body {
  flex: 1;
  min-width: 0;
  padding-top: 2px;
}
.rk-kicker {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 4px;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--accent-text);
  background: var(--accent-soft);
}
.rk-title {
  margin: 10px 0 0;
  font-size: 26px;
  font-weight: 680;
  letter-spacing: -0.015em;
  line-height: 1.3;
  overflow-wrap: anywhere;
}
.rk-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 16px;
  margin-top: 10px;
  font-size: 12.5px;
  color: var(--text-2);
}
.rk-meta-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.rk-intro {
  margin: 10px 0 0;
  max-width: 720px;
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--text-3);
}
.rk-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 16px;
}
.rk-list {
  padding-top: 6px;
}
.more-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 22px 0 6px;
}
.more-hint {
  font-size: 12px;
  color: var(--text-3);
}
@media (max-width: 900px) {
  .rk-head {
    flex-direction: column;
    gap: 16px;
  }
  .rk-cover {
    width: 132px;
    height: 132px;
  }
  .rk-title {
    font-size: 21px;
  }
}
</style>
