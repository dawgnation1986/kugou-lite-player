<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { CalendarDays, Play, RefreshCw, TriangleAlert } from 'lucide-vue-next'
import { api, type HomeData, type RadioScene } from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import SectionHeader from '@/components/SectionHeader.vue'
import PlaylistCard from '@/components/PlaylistCard.vue'
import RankCard from '@/components/RankCard.vue'
import TrackList from '@/components/TrackList.vue'
import EqualizerBars from '@/components/EqualizerBars.vue'
import { formatDateCN } from '@/utils/format'
import { usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'

const router = useRouter()
const player = usePlayerStore()
const ui = useUiStore()

const data = ref<HomeData | null>(null)
const scenes = ref<RadioScene[]>([])
const loading = ref(true)
const error = ref('')

const dailyTracks = computed(() => data.value?.daily?.tracks || [])
const dailyPreview = computed(() => dailyTracks.value.slice(0, 3))
const playlists = computed(() => (data.value?.playlists || []).slice(0, 10))
const ranks = computed(() => (data.value?.ranks || []).slice(0, 3))
const picks = computed(() => {
  const d = data.value
  if (!d?.picks) return { title: '为你精选', tracks: [] as HomeData['picks']['tracks'] }
  return { title: d.picks.title || '为你精选', tracks: (d.picks.tracks || []).slice(0, 10) }
})

function radioSub(s: RadioScene): string {
  if (s.key === 'red_heart_radio' || s.tagid === '-1') return '你的红心与常听'
  if (s.key === 'niche_radio' || s.tagid === '-2') return '绕开热歌榜'
  return '场景电台 · 免费听'
}

function openRadio(s: RadioScene) {
  router.push({ name: 'radio', query: { tagid: s.key } })
}

async function load() {
  loading.value = true
  error.value = ''
  const ctrl = new AbortController()
  const scenesPromise = api.radioScenes().then((r) => { scenes.value = (r.scenes || []).slice(0, 10) }).catch(() => {})
  try {
    data.value = await api.home(ctrl.signal)
  } catch (e: any) {
    if (ctrl.signal.aborted) return
    error.value = e?.message || '加载首页失败，请稍后再试'
  } finally {
    if (!ctrl.signal.aborted) loading.value = false
  }
  await scenesPromise
}

function playDaily(index = 0) {
  if (!dailyTracks.value.length) {
    ui.toast('每日推荐还在路上，稍后再试', 'info')
    return
  }
  player.playList(dailyTracks.value, index)
}

function playDailyFirst() {
  if (dailyTracks.value.length) player.playList(dailyTracks.value, 0)
}

onMounted(load)
</script>

<template>
  <div class="page discover">
    <div v-if="error && !data" class="state-box">
      <span class="state-icon"><TriangleAlert :size="24" /></span>
      <h3>没能加载出发现页</h3>
      <p class="selectable">{{ error }}</p>
      <button class="btn btn-primary" type="button" @click="load">
        <RefreshCw :size="15" />
        重新加载
      </button>
    </div>

    <template v-else-if="loading && !data">
      <div class="skeleton sk-hero" />
      <div class="sk-sec-head">
        <div class="skeleton" style="width: 110px; height: 18px" />
      </div>
      <div class="sk-grid">
        <div v-for="n in 5" :key="n" class="sk-card">
          <div class="skeleton sk-cover" />
          <div class="skeleton sk-line" :style="{ width: `${58 + ((n * 13) % 30)}%` }" />
          <div class="skeleton sk-line sm" style="width: 42%" />
        </div>
      </div>
    </template>

    <template v-else-if="data">
      <!-- 每日推荐 Hero -->
      <section class="hero">
        <button class="hero-cover" type="button" title="打开每日推荐" @click="router.push('/daily')">
          <CoverImage :src="data.daily.cover" alt="每日推荐封面" rounded="lg" :icon-size="36" />
        </button>
        <div class="hero-body">
          <div class="hero-kicker">
            <CalendarDays :size="14" />
            <span>每日推荐 · {{ formatDateCN(data.daily.date) }}</span>
          </div>
          <h1 class="hero-title">今天想听点什么？</h1>
          <p class="hero-desc">
            按你的口味准备了 {{ dailyTracks.length }} 首歌，每天零点更新。登录酷狗账号后，推荐会更贴近你平时的喜好。
          </p>
          <div class="hero-actions">
            <button class="btn btn-primary btn-lg" type="button" @click="playDailyFirst">
              <Play :size="16" fill="currentColor" :stroke-width="0" />
              播放全部
            </button>
            <RouterLink to="/daily" class="btn btn-ghost btn-lg">查看歌单</RouterLink>
          </div>
          <div v-if="dailyPreview.length" class="hero-preview">
            <button
              v-for="(t, i) in dailyPreview"
              :key="t.hash"
              class="hero-song"
              type="button"
              :class="{ current: player.currentTrack?.hash === t.hash }"
              :title="`播放 ${t.name} - ${t.artist}`"
              @click="playDaily(i)"
            >
              <EqualizerBars v-if="player.currentTrack?.hash === t.hash" :playing="player.playing" />
              <span v-else class="hs-idx tabular">{{ i + 1 }}</span>
              <span class="hs-name">{{ t.name }}</span>
              <span class="hs-artist">— {{ t.artist }}</span>
            </button>
          </div>
        </div>
      </section>

      <!-- 场景电台 -->
      <section v-if="scenes.length" class="sec">
        <SectionHeader title="场景电台 · 免费听" subtitle="红心 Radio、小众 Radio、专注 / 运动 / 睡前，点开直接开播" to="/radio" link-text="全部电台" />
        <div class="radio-grid">
          <button v-for="s in scenes" :key="s.key" class="radio-card" type="button" :title="s.name" @click="openRadio(s)">
            <span class="rc-icon">
              <img v-if="s.icon" :src="s.icon" alt="" loading="lazy" draggable="false" />
              <span v-else class="rc-icon-fallback">FM</span>
            </span>
            <span class="rc-text">
              <span class="rc-name truncate">{{ s.name }}</span>
              <span class="rc-sub truncate">{{ radioSub(s) }}</span>
            </span>
          </button>
        </div>
      </section>

      <!-- 推荐歌单 -->
      <section class="sec">
        <SectionHeader title="推荐歌单" subtitle="从酷狗概念版热榜里挑出来的歌单，点右下角按钮直接开播" />
        <div v-if="playlists.length" class="pl-grid">
          <PlaylistCard v-for="p in playlists" :key="`${p.gid}-${p.id}-${p.listid}`" :playlist="p" />
        </div>
        <div v-else class="state-box small">
          <p>暂时没有推荐歌单，过一会儿再刷新试试。</p>
        </div>
      </section>

      <!-- 精选 + 排行 -->
      <section class="sec bottom-grid">
        <div class="picks-col">
          <SectionHeader :title="picks.title" subtitle="概念版给你挑的今日口味">
            <button class="btn btn-subtle btn-sm" type="button" :disabled="!picks.tracks.length" @click="picks.tracks.length && player.playList(picks.tracks, 0)">
              <Play :size="13" fill="currentColor" :stroke-width="0" />
              播放
            </button>
          </SectionHeader>
          <TrackList :tracks="picks.tracks" />
        </div>
        <div class="ranks-col">
          <SectionHeader title="排行榜" subtitle="看看大家最近在听什么" to="/ranks" link-text="全部榜单" />
          <div v-if="ranks.length" class="rank-stack">
            <RankCard v-for="r in ranks" :key="r.id" :rank="r" />
          </div>
          <div v-else class="state-box small"><p>榜单数据暂时没取到。</p></div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.discover {
  display: flex;
  flex-direction: column;
}

/* Hero */
.hero {
  display: flex;
  align-items: center;
  gap: 26px;
  padding: 24px 28px 24px 24px;
  background: var(--hero-bg);
  border: 1px solid var(--hero-border);
  border-radius: var(--radius-xl);
  margin-bottom: 28px;
}
.hero-cover {
  width: 190px;
  height: 190px;
  flex: none;
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--cover-shadow);
  transition: transform 0.2s var(--ease);
}
.hero-cover:hover {
  transform: translateY(-2px);
}
.hero-body {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
}
.hero-kicker {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  align-self: flex-start;
  height: 24px;
  padding: 0 9px;
  border-radius: 99px;
  font-size: 12px;
  font-weight: 500;
  color: var(--hero-text-2);
  background: rgba(255, 255, 255, 0.35);
}
:root[data-theme='dark'] .hero-kicker {
  background: rgba(255, 255, 255, 0.06);
}
.hero-title {
  margin: 10px 0 0;
  font-size: 26px;
  font-weight: 680;
  letter-spacing: -0.015em;
  line-height: 1.25;
  color: var(--hero-text);
}
.hero-desc {
  margin: 8px 0 0;
  max-width: 560px;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--hero-text-2);
}
.hero-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 16px;
}
.hero-actions .btn-ghost {
  border-color: var(--hero-border);
  color: var(--hero-text);
}
.hero-actions .btn-ghost:hover {
  background: rgba(255, 255, 255, 0.35);
}
:root[data-theme='dark'] .hero-actions .btn-ghost:hover {
  background: rgba(255, 255, 255, 0.07);
}
.hero-preview {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--hero-border);
}
.hero-song {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  height: 24px;
  padding: 0 4px;
  margin-left: -4px;
  border-radius: var(--radius-sm);
  font-size: 12.5px;
  color: var(--hero-text-2);
  transition: background-color 0.12s var(--ease), color 0.12s var(--ease);
}
.hero-song:hover {
  color: var(--hero-text);
  background: rgba(255, 255, 255, 0.3);
}
:root[data-theme='dark'] .hero-song:hover {
  background: rgba(255, 255, 255, 0.07);
}
.hs-idx {
  font-size: 11px;
  opacity: 0.75;
  flex: none;
}
.hero-song.current {
  color: var(--hero-text);
  font-weight: 550;
}
.hs-name {
  color: inherit;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 190px;
}
.hs-artist {
  white-space: nowrap;
  opacity: 0.82;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 120px;
}

.radio-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
}
.radio-card {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 10px 11px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border);
  background: var(--surface);
  text-align: left;
  transition: border-color 0.13s var(--ease), background-color 0.13s var(--ease), transform 0.13s var(--ease), box-shadow 0.13s var(--ease);
}
.radio-card:hover {
  background: var(--surface-hover);
  border-color: var(--border-strong, var(--border));
  transform: translateY(-1px);
  box-shadow: var(--shadow-sm);
}
.rc-icon {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  overflow: hidden;
  flex: none;
  background: var(--surface-3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.rc-icon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.rc-icon-fallback {
  font-size: 11px;
  font-weight: 700;
  color: var(--accent-text);
  letter-spacing: 0.03em;
}
.rc-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.rc-name {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text);
}
.rc-sub {
  font-size: 11.5px;
  color: var(--text-3);
}

/* Sections */
.sec {
  margin-bottom: 28px;
}
.pl-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 20px 20px;
}
.bottom-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.9fr) minmax(300px, 1fr);
  gap: 26px;
  align-items: start;
}
.picks-col,
.ranks-col {
  min-width: 0;
}
.rank-stack {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.state-box.small {
  padding: 32px 16px;
}

/* Skeleton */
.sk-hero {
  height: 240px;
  border-radius: var(--radius-xl);
  margin-bottom: 28px;
}
.sk-sec-head {
  margin-bottom: 16px;
}
.sk-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 20px;
}
.sk-card {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.sk-cover {
  width: 100%;
  aspect-ratio: 1 / 1;
  border-radius: var(--radius-lg);
}
.sk-line {
  height: 13px;
  border-radius: 3px;
}
.sk-line.sm {
  height: 10px;
}

@media (max-width: 1280px) {
  .pl-grid,
  .sk-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .radio-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
@media (max-width: 1080px) {
  .bottom-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .rank-stack {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: 10px;
  }
}
@media (max-width: 900px) {
  .hero {
    flex-direction: column;
    align-items: flex-start;
    gap: 18px;
    padding: 20px;
  }
  .hero-cover {
    width: 140px;
    height: 140px;
  }
  .pl-grid,
  .sk-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .radio-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>