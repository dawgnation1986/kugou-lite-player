<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, CalendarDays, Disc3, Loader2, Play, RefreshCw, TriangleAlert } from 'lucide-vue-next'
import { api, type Album, type Track } from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import TrackList from '@/components/TrackList.vue'
import { usePlayerStore } from '@/stores/player'

const route = useRoute()
const router = useRouter()
const player = usePlayerStore()

const albumId = computed(() => String(route.params.id || ''))
const album = ref<Album | null>(null)
const tracks = ref<Track[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const loadingMore = ref(false)
const error = ref('')
const introOpen = ref(false)

function queryMeta() {
  const q = route.query
  return {
    name: typeof q.name === 'string' ? q.name : '',
    artist: typeof q.artist === 'string' ? q.artist : '',
    cover: typeof q.cover === 'string' ? q.cover : '',
    publishTime: typeof q.publishTime === 'string' ? q.publishTime : '',
  }
}

async function load(reset = true) {
  if (!albumId.value) return
  if (reset) {
    loading.value = true
    error.value = ''
    page.value = 1
  } else {
    loadingMore.value = true
  }
  const target = reset ? 1 : page.value + 1
  try {
    const r = await api.album(albumId.value, queryMeta(), target, 50)
    if (reset) {
      album.value = { ...r.album, name: r.album.name && r.album.name !== '未知专辑' ? r.album.name : queryMeta().name || r.album.name, artist: r.album.artist && r.album.artist !== '未知歌手' ? r.album.artist : queryMeta().artist || r.album.artist, cover: r.album.cover || queryMeta().cover, publishTime: r.album.publishTime || queryMeta().publishTime }
      tracks.value = r.tracks || []
      total.value = Number(r.total) || tracks.value.length
    } else {
      const seen = new Set(tracks.value.map((t) => t.hash))
      tracks.value = tracks.value.concat((r.tracks || []).filter((t) => !seen.has(t.hash)))
    }
    page.value = target
  } catch (e: any) {
    if (reset) error.value = e?.message || '获取专辑失败'
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

function playAll() {
  if (!tracks.value.length) return
  player.playList(tracks.value, 0)
}

const hasMore = computed(() => tracks.value.length > 0 && tracks.value.length < total.value)
const displayName = computed(() => album.value?.name || queryMeta().name || '专辑')
const displayArtist = computed(() => album.value?.artist || queryMeta().artist || '')
const displayCover = computed(() => album.value?.cover || queryMeta().cover || '')
const publishTime = computed(() => album.value?.publishTime || queryMeta().publishTime || '')
const introText = computed(() => album.value?.intro || '')

onMounted(() => load(true))
watch(albumId, () => load(true))
</script>

<template>
  <div class="page album-view">
    <button class="back-link" type="button" @click="router.back()">
      <ArrowLeft :size="15" />
      返回
    </button>

    <div v-if="error" class="state-box">
      <span class="state-icon"><TriangleAlert :size="24" /></span>
      <h3>专辑页没加载出来</h3>
      <p class="selectable">{{ error }}</p>
      <button class="btn btn-primary" type="button" @click="load(true)">
        <RefreshCw :size="15" />
        重试
      </button>
    </div>

    <template v-else>
      <section class="album-hero">
        <div class="album-cover">
          <CoverImage :src="displayCover" :alt="displayName" rounded="md" :icon-size="38" />
        </div>
        <div class="album-main">
          <p class="album-kicker">专辑</p>
          <h1 class="album-name">{{ displayName }}</h1>
          <p class="album-artist">{{ displayArtist }}</p>
          <div class="album-meta">
            <span v-if="publishTime"><CalendarDays :size="13" /> {{ publishTime }}</span>
            <span><Disc3 :size="13" /> {{ total }} 首歌曲</span>
          </div>
          <p v-if="introText" class="album-intro" :class="{ open: introOpen }">{{ introText }}</p>
          <button v-if="introText && introText.length > 100" class="intro-toggle" type="button" @click="introOpen = !introOpen">
            {{ introOpen ? '收起简介' : '展开简介' }}
          </button>
          <div class="album-actions">
            <button class="btn btn-primary" type="button" :disabled="!tracks.length" @click="playAll">
              <Play :size="15" fill="currentColor" :stroke-width="0" />
              播放整张专辑
            </button>
          </div>
        </div>
      </section>

      <section class="album-songs">
        <TrackList :tracks="tracks" :loading="loading" :skeleton-count="8" />
        <div v-if="tracks.length" class="more-wrap">
          <button v-if="hasMore" class="btn btn-ghost" type="button" :disabled="loadingMore" @click="load(false)">
            <Loader2 v-if="loadingMore" :size="15" class="spin" />
            <span v-else>加载更多</span>
          </button>
          <span class="more-hint">
            已显示 {{ tracks.length }} / {{ total }} 首<template v-if="!hasMore"> · 已经到底了</template>
          </span>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.album-view {
  max-width: 980px;
}
.back-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 10px 0 6px;
  margin-bottom: 10px;
  border-radius: 99px;
  font-size: 12.5px;
  color: var(--text-2);
  transition: background-color 0.13s var(--ease), color 0.13s var(--ease);
}
.back-link:hover {
  background: var(--surface-hover);
  color: var(--text);
}
.album-hero {
  display: flex;
  align-items: flex-start;
  gap: 24px;
  padding: 24px;
  border-radius: 18px;
  background:
    radial-gradient(85% 130% at 100% 0%, var(--accent-softer) 0%, transparent 54%),
    var(--surface);
  border: 1px solid var(--border);
  margin-bottom: 22px;
}
.album-cover {
  flex: none;
  width: 168px;
  height: 168px;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 16px 30px -16px rgba(10, 25, 55, 0.55);
}
.album-main {
  min-width: 0;
  flex: 1;
}
.album-kicker {
  margin: 2px 0 2px;
  font-size: 11.5px;
  font-weight: 650;
  letter-spacing: 0.12em;
  color: var(--accent-text);
}
.album-name {
  margin: 0 0 4px;
  font-size: 26px;
  line-height: 1.25;
  font-weight: 760;
  color: var(--text);
}
.album-artist {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 550;
  color: var(--text-2);
}
.album-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  font-size: 12.5px;
  color: var(--text-2);
  margin-bottom: 10px;
}
.album-meta span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.album-intro {
  margin: 0 0 4px;
  max-width: 640px;
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--text-2);
  white-space: pre-line;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.album-intro.open {
  display: block;
  -webkit-line-clamp: unset;
}
.intro-toggle {
  padding: 0;
  font-size: 12px;
  color: var(--accent-text);
  font-weight: 550;
}
.album-actions {
  margin-top: 14px;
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
@media (max-width: 720px) {
  .album-hero {
    flex-direction: column;
    gap: 16px;
  }
  .album-cover {
    width: 120px;
    height: 120px;
  }
}
</style>