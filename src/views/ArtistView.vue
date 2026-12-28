<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, Disc3, Loader2, Play, RefreshCw, TriangleAlert, UsersRound } from 'lucide-vue-next'
import { api, type ArtistInfo, type Track } from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import TrackList from '@/components/TrackList.vue'
import { usePlayerStore } from '@/stores/player'
import { formatCount } from '@/utils/format'

const route = useRoute()
const router = useRouter()
const player = usePlayerStore()

const artistId = computed(() => String(route.params.id || ''))
const info = ref<ArtistInfo | null>(null)
const tracks = ref<Track[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const loadingMore = ref(false)
const error = ref('')
const introOpen = ref(false)

async function load(reset = true) {
  if (!artistId.value) return
  if (reset) {
    loading.value = true
    error.value = ''
    page.value = 1
  } else {
    loadingMore.value = true
  }
  const target = reset ? 1 : page.value + 1
  try {
    const r = await api.artist(artistId.value, target, 30)
    if (reset) {
      info.value = r.info
      tracks.value = r.tracks || []
      total.value = Number(r.total) || tracks.value.length
    } else {
      const seen = new Set(tracks.value.map((t) => t.hash))
      tracks.value = tracks.value.concat((r.tracks || []).filter((t) => !seen.has(t.hash)))
      if (info.value && r.info) info.value = { ...info.value, fans: r.info.fans, albums: r.info.albums, intro: info.value.intro || r.info.intro }
    }
    page.value = target
  } catch (e: any) {
    if (reset) error.value = e?.message || '获取歌手信息失败'
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

function playHot() {
  if (!tracks.value.length) return
  player.playList(tracks.value, 0)
}

const hasMore = computed(() => tracks.value.length > 0 && tracks.value.length < total.value)
const introText = computed(() => info.value?.intro || '')

onMounted(() => load(true))
watch(artistId, () => load(true))
</script>

<template>
  <div class="page artist-view">
    <button class="back-link" type="button" @click="router.back()">
      <ArrowLeft :size="15" />
      返回
    </button>

    <div v-if="error" class="state-box">
      <span class="state-icon"><TriangleAlert :size="24" /></span>
      <h3>歌手页没加载出来</h3>
      <p class="selectable">{{ error }}</p>
      <button class="btn btn-primary" type="button" @click="load(true)">
        <RefreshCw :size="15" />
        重试
      </button>
    </div>

    <template v-else-if="loading && !info">
      <div class="artist-hero sk-hero">
        <div class="skeleton sk-avatar" />
        <div class="sk-lines">
          <div class="skeleton sk-line" style="width: 34%" />
          <div class="skeleton sk-line sm" style="width: 52%" />
          <div class="skeleton sk-line sm" style="width: 42%" />
        </div>
      </div>
    </template>

    <template v-else-if="info">
      <section class="artist-hero">
        <div class="artist-avatar-wrap">
          <CoverImage :src="info.avatar" :alt="info.name" rounded="full" :icon-size="34" />
        </div>
        <div class="artist-main">
          <p class="artist-kicker">歌手</p>
          <h1 class="artist-name">{{ info.name }}</h1>
          <div class="artist-stats">
            <span><strong>{{ formatCount(info.songs || total) }}</strong> 首歌曲</span>
            <span><strong>{{ info.albums || 0 }}</strong> 张专辑</span>
            <span><UsersRound :size="13" /><strong>{{ formatCount(info.fans) }}</strong> 粉丝</span>
          </div>
          <p v-if="introText" class="artist-intro" :class="{ open: introOpen }">{{ introText }}</p>
          <button v-if="introText && introText.length > 90" class="intro-toggle" type="button" @click="introOpen = !introOpen">
            {{ introOpen ? '收起简介' : '展开简介' }}
          </button>
          <div class="artist-actions">
            <button class="btn btn-primary" type="button" :disabled="!tracks.length" @click="playHot">
              <Play :size="15" fill="currentColor" :stroke-width="0" />
              播放热门歌曲
            </button>
          </div>
        </div>
      </section>

      <section class="artist-songs">
        <div class="sec-head">
          <div>
            <h2><Disc3 :size="17" /> 热门歌曲</h2>
            <p>按播放热度排序，共 {{ total }} 首</p>
          </div>
        </div>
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
.artist-view {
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
.artist-hero {
  display: flex;
  align-items: flex-start;
  gap: 24px;
  padding: 26px 26px 24px;
  border-radius: 18px;
  background:
    radial-gradient(90% 140% at 100% 0%, var(--accent-softer) 0%, transparent 56%),
    var(--surface);
  border: 1px solid var(--border);
  margin-bottom: 24px;
}
.artist-avatar-wrap {
  flex: none;
  width: 132px;
  height: 132px;
  border-radius: 50%;
  overflow: hidden;
  box-shadow: 0 12px 26px -14px rgba(20, 50, 110, 0.45);
}
.artist-main {
  min-width: 0;
  flex: 1;
}
.artist-kicker {
  margin: 2px 0 2px;
  font-size: 11.5px;
  font-weight: 650;
  letter-spacing: 0.12em;
  color: var(--accent-text);
}
.artist-name {
  margin: 0 0 10px;
  font-size: 28px;
  line-height: 1.2;
  font-weight: 760;
  color: var(--text);
}
.artist-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 18px;
  font-size: 12.5px;
  color: var(--text-2);
  margin-bottom: 10px;
}
.artist-stats span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.artist-stats strong {
  color: var(--text);
  font-weight: 650;
}
.artist-intro {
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
.artist-intro.open {
  display: block;
  -webkit-line-clamp: unset;
}
.intro-toggle {
  padding: 0;
  font-size: 12px;
  color: var(--accent-text);
  font-weight: 550;
}
.artist-actions {
  margin-top: 14px;
}
.artist-songs .sec-head {
  margin-bottom: 10px;
}
.sec-head h2 {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0 0 3px;
  font-size: 17px;
  font-weight: 680;
  color: var(--text);
}
.sec-head p {
  margin: 0;
  font-size: 12.5px;
  color: var(--text-2);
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
.sk-hero {
  align-items: center;
}
.sk-avatar {
  width: 132px;
  height: 132px;
  border-radius: 50%;
  flex: none;
}
.sk-lines {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.sk-line {
  height: 18px;
  border-radius: 6px;
}
.sk-line.sm {
  height: 12px;
}
@media (max-width: 720px) {
  .artist-hero {
    padding: 18px;
    gap: 14px;
  }
  .artist-avatar-wrap,
  .sk-avatar {
    width: 88px;
    height: 88px;
  }
  .artist-name {
    font-size: 22px;
  }
}
</style>