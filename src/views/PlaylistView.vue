<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronLeft, Clock3, Headphones, Play, RefreshCw, TriangleAlert, UserRound } from 'lucide-vue-next'
import { api, type Playlist, type Track } from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import TrackList from '@/components/TrackList.vue'
import { formatCount } from '@/utils/format'
import { usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'

const route = useRoute()
const router = useRouter()
const player = usePlayerStore()
const ui = useUiStore()

const info = ref<Playlist | null>(null)
const tracks = ref<Track[]>([])
const total = ref(0)
const loading = ref(true)
const error = ref('')

const playlistId = computed(() => String(route.params.id || ''))
const listid = computed(() => (typeof route.query.listid === 'string' ? route.query.listid : ''))
const nameHint = computed(() => (typeof route.query.name === 'string' ? route.query.name : ''))

const totalText = computed(() => {
  const sec = tracks.value.reduce((sum, t) => sum + (Number(t.duration) || 0), 0)
  const min = Math.round(sec / 60)
  if (min < 1) return ''
  if (min < 60) return `${min} 分钟`
  return `${Math.floor(min / 60)} 小时 ${min % 60} 分钟`
})

async function load() {
  if (!playlistId.value) {
    error.value = '缺少歌单参数'
    loading.value = false
    return
  }
  loading.value = true
  error.value = ''
  try {
    const r = await api.playlist(playlistId.value, { listid: listid.value || undefined, name: nameHint.value || undefined })
    info.value = r.info
    tracks.value = r.tracks || []
    total.value = Number(r.total) || tracks.value.length
    if (!player.playing) document.title = `${r.info?.name || '歌单'} · 概念播放器`
  } catch (e: any) {
    error.value = e?.message || '加载歌单失败'
  } finally {
    loading.value = false
  }
}

function playAll() {
  if (!tracks.value.length) {
    ui.toast('这个歌单里暂时没有可播放的歌曲', 'info')
    return
  }
  player.playList(tracks.value, 0)
}

function goBack() {
  if (window.history.length > 1) router.back()
  else router.push('/')
}

onMounted(load)
</script>

<template>
  <div class="page playlist-view">
    <button class="back-link" type="button" @click="goBack">
      <ChevronLeft :size="15" />
      返回
    </button>

    <div v-if="error && !info" class="state-box">
      <span class="state-icon"><TriangleAlert :size="24" /></span>
      <h3>歌单没能打开</h3>
      <p class="selectable">{{ error }}</p>
      <button class="btn btn-primary" type="button" @click="load">
        <RefreshCw :size="15" />
        重新加载
      </button>
    </div>

    <template v-else>
      <header class="pl-head">
        <div class="pl-cover">
          <div v-if="loading && !info" class="skeleton pl-cover-sk" />
          <CoverImage v-else :src="info?.cover || ''" :alt="info?.name || '歌单封面'" rounded="lg" :icon-size="40" />
        </div>

        <div class="pl-body">
          <span class="pl-kicker">歌单</span>
          <h1 class="pl-title selectable">{{ info?.name || nameHint || '歌单详情' }}</h1>

          <div v-if="info" class="pl-meta">
            <span class="meta-item">
              <span class="author-avatar"><UserRound :size="12" /></span>
              <span class="truncate author-name">{{ info.author || '酷狗音乐' }}</span>
            </span>
            <span v-if="info.playCount > 0" class="meta-item">
              <Headphones :size="13" />
              <span class="tabular">{{ formatCount(info.playCount) }} 次播放</span>
            </span>
            <span class="meta-item">
              <span class="tabular">{{ tracks.length || info.songCount || 0 }} 首歌曲</span>
            </span>
            <span v-if="totalText" class="meta-item">
              <Clock3 :size="13" />
              <span>{{ totalText }}</span>
            </span>
          </div>
          <div v-else-if="loading" class="pl-meta">
            <div class="skeleton sk-meta" style="width: 220px" />
          </div>

          <p v-if="info?.intro" class="pl-intro clamp-2 selectable" :title="info.intro">{{ info.intro }}</p>
          <p v-else-if="info?.tags?.length" class="pl-intro">标签：{{ info.tags.join(' / ') }}</p>

          <div v-if="info?.tags?.length && info?.intro" class="pl-tags">
            <span v-for="tag in info.tags.slice(0, 5)" :key="tag" class="chip">{{ tag }}</span>
          </div>

          <div class="pl-actions">
            <button class="btn btn-primary btn-lg" type="button" :disabled="loading || !tracks.length" @click="playAll">
              <Play :size="16" fill="currentColor" :stroke-width="0" />
              播放全部
            </button>
            <span v-if="total > tracks.length && info" class="pl-more-hint">
              当前接口只取了前 {{ tracks.length }} 首（共 {{ total }} 首）
            </span>
          </div>
        </div>
      </header>

      <section class="pl-list">
        <TrackList :tracks="tracks" :loading="loading" :skeleton-count="12" :show-header="true">
          <template #empty>
            <div class="state-box">
              <h3>这个歌单还是空的</h3>
              <p>去酷狗概念版里给它添几首歌，这里马上就能看到。</p>
            </div>
          </template>
        </TrackList>
      </section>
    </template>
  </div>
</template>

<style scoped>
.pl-head {
  display: flex;
  align-items: flex-start;
  gap: 24px;
  padding-bottom: 24px;
  margin-bottom: 8px;
  border-bottom: 1px solid var(--border-soft);
}
.pl-cover {
  width: 188px;
  height: 188px;
  flex: none;
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--cover-shadow);
  background: var(--surface-3);
}
.pl-cover-sk {
  width: 100%;
  height: 100%;
  border-radius: 0;
}
.pl-body {
  flex: 1;
  min-width: 0;
  padding-top: 2px;
}
.pl-kicker {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 4px;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--accent-text);
  background: var(--accent-soft);
}
.pl-title {
  margin: 10px 0 0;
  font-size: 26px;
  font-weight: 680;
  letter-spacing: -0.015em;
  line-height: 1.3;
  overflow-wrap: anywhere;
}
.pl-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 16px;
  margin-top: 10px;
  font-size: 12.5px;
  color: var(--text-2);
}
.meta-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  max-width: 260px;
}
.author-avatar {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--surface-3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-2);
  flex: none;
}
.author-name {
  font-weight: 500;
  color: var(--text);
}
.pl-intro {
  margin: 10px 0 0;
  max-width: 720px;
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--text-3);
}
.pl-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.pl-actions {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 16px;
}
.pl-more-hint {
  font-size: 12px;
  color: var(--text-3);
}
.pl-list {
  padding-top: 6px;
}
.sk-meta {
  height: 14px;
  border-radius: 3px;
}
@media (max-width: 900px) {
  .pl-head {
    flex-direction: column;
    gap: 16px;
  }
  .pl-cover {
    width: 136px;
    height: 136px;
  }
  .pl-title {
    font-size: 21px;
  }
}
</style>