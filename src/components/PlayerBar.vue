<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Captions,
  Heart,
  ListMusic,
  ListOrdered,
  Loader2,
  Minimize2,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-vue-next'
import CoverImage from './CoverImage.vue'
import { api, type Track } from '@/api'
import { formatCount, formatDuration } from '@/utils/format'
import { playModeLabel, usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'
import { useUserStore } from '@/stores/user'

const player = usePlayerStore()
const ui = useUiStore()
const user = useUserStore()
const router = useRouter()
const route = useRoute()

const track = computed(() => player.currentTrack)
const modeLabel = computed(() => `播放模式：${playModeLabel(player.mode)}（点击切换）`)
const modeIcon = computed(() => {
  if (player.mode === 'repeat') return Repeat
  if (player.mode === 'repeat-one') return Repeat1
  if (player.mode === 'shuffle') return Shuffle
  return ListOrdered
})

const QUALITY_FALLBACK: Record<string, string> = { '128': '标准', '320': '高品', flac: 'FLAC', high: 'Hi-Res' }
const qualityText = computed(() => {
  if (track.value && player.qualityLabel) return player.qualityLabel
  return QUALITY_FALLBACK[ui.settings.quality] || '标准'
})

const progressPct = computed(() => {
  if (!player.duration || player.duration <= 0) return 0
  return Math.min(100, Math.max(0, (player.currentTime / player.duration) * 100))
})
const progressValue = computed(() => Math.min(player.currentTime, player.duration || 0))

const volPct = computed(() => (player.muted ? 0 : Math.round(player.volume * 100)))
const volumeIcon = computed(() => {
  if (player.muted || player.volume <= 0) return VolumeX
  if (player.volume < 0.5) return Volume1
  return Volume2
})

function onSeek(e: Event) {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) player.seek(v)
}
function onVolume(e: Event) {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) player.setVolume(v)
}

function openPlayer() {
  if (route.name !== 'player') router.push('/player')
}

const collectCount = ref(0)
let countSeq = 0
async function loadCollectCount(t: Track | null) {
  const seq = ++countSeq
  collectCount.value = 0
  if (!t || !t.mixId) return
  try {
    const r = await api.collectCount(t.mixId)
    if (seq === countSeq && track.value?.hash === t.hash) collectCount.value = Number(r.count) || 0
  } catch {}
}
watch(() => track.value?.mixId, (mixId) => loadCollectCount(track.value), { immediate: true })

async function onLike() {
  const t = track.value
  if (!t) return
  if (t.source === 'local') {
    ui.toast('本地歌曲不支持同步到酷狗红心', 'info', 2000)
    return
  }
  if (!user.loggedIn) {
    ui.toast('请先登录酷狗账号，再喜欢歌曲', 'info')
    router.push({ name: 'login', query: { redirect: route.fullPath } })
    return
  }
  const wasLiked = user.isLiked(t)
  const r = await user.toggleLike(t)
  if (r.ok) {
    if (collectCount.value > 0 || wasLiked) collectCount.value = Math.max(0, collectCount.value + (r.liked ? 1 : -1))
    ui.toast(r.liked ? `已喜欢「${t.name}」，同步到酷狗「我喜欢」` : `已取消喜欢「${t.name}」`, 'success', 1800)
  } else if (r.message && r.message !== 'NOT_LOGGED_IN') {
    ui.toast(r.message, 'error', 3400)
  }
}
</script>

<template>
  <footer class="player-bar">
    <div class="pb-left">
      <button class="pb-cover" type="button" :title="track ? '打开沉浸播放页' : '还没有播放歌曲'" @click="openPlayer">
        <CoverImage v-if="track" :src="track.cover" :alt="track.name" rounded="md" :icon-size="20" />
        <span v-else class="pb-cover-empty"><Music2 :size="20" /></span>
      </button>
      <div class="pb-info">
        <template v-if="track">
          <div class="pb-title-row">
            <RouterLink to="/player" class="pb-title truncate" :title="track.name">{{ track.name }}</RouterLink>
            <span v-if="track.vip" class="badge-vip">VIP</span>
          </div>
          <div class="pb-artist truncate" :title="track.artist">{{ track.artist }}</div>
        </template>
        <template v-else>
          <div class="pb-title empty">还没有播放歌曲</div>
          <div class="pb-artist">从发现页挑一首开始吧</div>
        </template>
      </div>
    </div>

    <div class="pb-center">
      <div class="pb-controls">
        <button class="icon-btn mode-btn" type="button" :title="modeLabel" @click="player.cycleMode()">
          <component :is="modeIcon" :size="17" />
        </button>
        <button class="icon-btn" type="button" title="上一首 (Ctrl + ←)" :disabled="!player.queue.length" @click="player.prev()">
          <SkipBack :size="19" fill="currentColor" :stroke-width="1.2" />
        </button>
        <button
          class="play-btn"
          type="button"
          :title="player.playing ? '暂停 (空格)' : '播放 (空格)'"
          :disabled="!player.queue.length && !track"
          @click="player.togglePlay()"
        >
          <Loader2 v-if="player.loadingTrack" :size="19" class="spin" />
          <Pause v-else-if="player.playing" :size="19" fill="currentColor" :stroke-width="0" />
          <Play v-else :size="19" fill="currentColor" :stroke-width="0" class="play-glyph" />
        </button>
        <button class="icon-btn" type="button" title="下一首 (Ctrl + →)" :disabled="!player.queue.length" @click="player.next()">
          <SkipForward :size="19" fill="currentColor" :stroke-width="1.2" />
        </button>
        <button
          class="quality-pill"
          type="button"
          :title="`当前音质：${qualityText}（点击去设置里修改）`"
          @click="router.push('/settings')"
        >
          {{ qualityText }}
        </button>
      </div>
      <div class="pb-progress">
        <span class="pb-time tabular">{{ formatDuration(track ? player.currentTime : 0) }}</span>
        <input
          class="slider"
          type="range"
          min="0"
          :max="player.duration > 0 ? player.duration : 1"
          step="0.1"
          :value="progressValue"
          :style="{ '--p': progressPct + '%' }"
          :disabled="!track"
          aria-label="播放进度"
          @input="onSeek"
        />
        <span class="pb-time tabular">{{ formatDuration(track ? player.duration : 0) }}</span>
      </div>
    </div>

    <div class="pb-right">
      <span v-if="track && player.trial" class="trial-pill" title="当前只能播放试听片段，登录并开通权益后可听完整版">试听</span>
      <button
        v-if="track"
        class="like-pill"
        :class="{ liked: user.isLiked(track), busy: user.isLikeBusy(track) }"
        type="button"
        :title="user.isLiked(track) ? '取消喜欢' : '喜欢（红心，同步到酷狗「我喜欢」）'"
        :disabled="user.isLikeBusy(track)"
        @click="onLike"
      >
        <Loader2 v-if="user.isLikeBusy(track)" :size="16" class="spin" />
        <Heart v-else :size="17" :fill="user.isLiked(track) ? 'currentColor' : 'none'" />
        <span v-if="collectCount > 0" class="like-num tabular">{{ formatCount(collectCount) }}</span>
      </button>
      <button
        class="icon-btn"
        :class="{ 'is-active': route.name === 'player' }"
        type="button"
        title="沉浸播放页 / 歌词"
        @click="openPlayer"
      >
        <Captions :size="18" />
      </button>
      <button
        class="icon-btn"
        type="button"
        title="迷你播放器（紧凑小窗，内置迷你模式）"
        @click="router.push({ name: 'mini' })"
      >
        <Minimize2 :size="17" />
      </button>
      <button
        class="icon-btn"
        :class="{ 'is-active': ui.queueOpen }"
        type="button"
        :title="`播放队列（${player.queue.length} 首）`"
        @click="ui.queueOpen = !ui.queueOpen"
      >
        <ListMusic :size="18" />
      </button>
      <button class="icon-btn" type="button" :title="player.muted ? '取消静音' : '静音'" @click="player.toggleMute()">
        <component :is="volumeIcon" :size="18" />
      </button>
      <input
        class="slider vol-slider"
        type="range"
        min="0"
        max="1"
        step="0.01"
        :value="player.muted ? 0 : player.volume"
        :style="{ '--p': volPct + '%' }"
        aria-label="音量"
        @input="onVolume"
      />
    </div>
  </footer>
</template>

<style scoped>
.player-bar {
  height: var(--player-h);
  display: grid;
  grid-template-columns: minmax(200px, 1fr) minmax(340px, 1.5fr) minmax(200px, 1fr);
  align-items: center;
  gap: 16px;
  padding: 0 16px;
  background: var(--player-bg);
  border-top: 1px solid var(--border);
  user-select: none;
}
.pb-left {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}
.pb-cover {
  width: 48px;
  height: 48px;
  border-radius: var(--radius-md);
  overflow: hidden;
  flex: none;
  box-shadow: var(--shadow-sm);
  transition: transform 0.15s var(--ease);
}
.pb-cover:hover {
  transform: scale(1.03);
}
.pb-cover-empty {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--surface-3);
  color: var(--text-3);
}
.pb-info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.pb-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.pb-title {
  font-size: 13.5px;
  font-weight: 550;
  color: var(--text);
  min-width: 0;
}
a.pb-title:hover {
  color: var(--accent-text);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.pb-title.empty {
  color: var(--text-2);
  font-weight: 500;
}
.pb-artist {
  font-size: 12px;
  color: var(--text-3);
}
.pb-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-width: 0;
}
.pb-controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 40px;
}
.pb-controls .icon-btn {
  width: 32px;
  height: 32px;
}
.pb-controls .icon-btn:disabled {
  opacity: 0.35;
  cursor: default;
  background: transparent;
}
.play-btn {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--accent);
  color: #fff;
  flex: none;
  box-shadow: var(--shadow-sm);
  transition: background-color 0.13s var(--ease), transform 0.1s var(--ease), opacity 0.13s var(--ease);
}
.play-btn:hover:not(:disabled) {
  background: var(--accent-hover);
}
.play-btn:active:not(:disabled) {
  transform: scale(0.95);
}
.play-btn:disabled {
  opacity: 0.4;
  cursor: default;
}
.play-glyph {
  margin-left: 2px;
}
.quality-pill {
  height: 22px;
  min-width: 44px;
  padding: 0 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--accent-text);
  background: var(--accent-softer);
  border: 1px solid var(--accent-soft);
  border-radius: 4px;
  transition: background-color 0.13s var(--ease);
}
.quality-pill:hover {
  background: var(--accent-soft);
}
.pb-progress {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  max-width: 560px;
  min-width: 0;
}
.pb-time {
  font-size: 11px;
  color: var(--text-3);
  width: 36px;
  flex: none;
}
.pb-time:first-child {
  text-align: right;
}
.pb-progress .slider {
  flex: 1;
  min-width: 0;
}
.pb-right {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  min-width: 0;
}
.pb-right .icon-btn.is-active {
  background: var(--accent-soft);
  color: var(--accent-text);
}
.like-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 8px;
  border-radius: var(--radius-sm);
  color: var(--text-2);
  transition: background-color 0.12s var(--ease), color 0.12s var(--ease);
  flex: none;
}
.like-pill:hover:not(:disabled) {
  background: var(--surface-hover);
  color: #e83658;
}
.like-pill.liked {
  color: #ff4d6a;
}
.like-pill.liked:hover:not(:disabled) {
  background: rgba(255, 77, 106, 0.12);
  color: #ff4d6a;
}
.like-pill:disabled {
  cursor: default;
}
.like-num {
  font-size: 11.5px;
  font-weight: 550;
  line-height: 1;
}
.trial-pill {
  height: 20px;
  padding: 0 6px;
  display: inline-flex;
  align-items: center;
  font-size: 11px;
  font-weight: 600;
  color: var(--warning);
  background: var(--warning-soft);
  border-radius: 4px;
  margin-right: 2px;
  flex: none;
}
.vol-slider {
  width: 86px;
  flex: none;
  margin-left: 4px;
}
@media (max-width: 1180px) {
  .vol-slider {
    display: none;
  }
}
@media (max-width: 1000px) {
  .player-bar {
    grid-template-columns: minmax(160px, 0.9fr) minmax(300px, 1.5fr) minmax(120px, 0.7fr);
    gap: 10px;
    padding: 0 12px;
  }
  .quality-pill {
    display: none;
  }
}
</style>