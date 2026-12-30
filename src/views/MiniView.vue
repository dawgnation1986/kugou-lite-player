<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { AudioLines, Heart, Loader2, Maximize2 } from 'lucide-vue-next'
import CoverImage from '@/components/CoverImage.vue'
import LxIcon from '@/components/LxIcon.vue'
import { formatDuration } from '@/utils/format'
import { usePlayerStore } from '@/stores/player'
import { useUserStore } from '@/stores/user'
import { useUiStore } from '@/stores/ui'

const router = useRouter()
const player = usePlayerStore()
const user = useUserStore()
const ui = useUiStore()

const track = computed(() => player.currentTrack)
const isLocal = computed(() => track.value?.source === 'local')
const liked = computed(() => (track.value && !isLocal.value ? user.isLiked(track.value) : false))
const likeBusy = computed(() => (track.value ? user.isLikeBusy(track.value) : false))
const modeIcon = computed(() => {
  if (player.mode === 'repeat') return 'list-loop'
  if (player.mode === 'repeat-one') return 'single-loop'
  if (player.mode === 'shuffle') return 'list-random'
  return 'list-order'
})

function desktopBridge(): any {
  return (window as any).kgDesktop || null
}

function exitMini() {
  const bridge = desktopBridge()
  if (bridge && typeof bridge.setMiniMode === 'function') bridge.setMiniMode(false).catch(() => {})
  router.push('/player')
}

function onSeek(e: Event) {
  const v = Number((e.target as HTMLInputElement).value) || 0
  player.seek(v)
}

async function toggleLike() {
  const t = track.value
  if (!t) return
  if (isLocal.value) {
    ui.toast('本地歌曲不支持同步到酷狗红心', 'info', 1800)
    return
  }
  if (!user.loggedIn) {
    ui.toast('请先登录酷狗账号，再喜欢歌曲', 'info', 1800)
    return
  }
  const r = await user.toggleLike(t)
  if (r.ok) ui.toast(r.liked ? `已喜欢「${t.name}」` : `已取消喜欢「${t.name}」`, 'success', 1600)
  else if (r.message && r.message !== 'NOT_LOGGED_IN') ui.toast(r.message, 'error', 2600)
}

onMounted(() => {
  const bridge = desktopBridge()
  if (bridge && typeof bridge.setMiniMode === 'function') bridge.setMiniMode(true).catch(() => {})
})

onBeforeUnmount(() => {
  const bridge = desktopBridge()
  if (bridge && typeof bridge.setMiniMode === 'function') bridge.setMiniMode(false).catch(() => {})
})
</script>

<template>
  <div class="mini-root">
    <div v-if="track?.cover" class="mini-bg" :style="{ backgroundImage: `url(${track.cover})` }"></div>
    <div class="mini-bg-fallback"></div>

    <header class="mini-top">
      <span class="mini-brand"><AudioLines :size="15" :stroke-width="2.2" /> 迷你播放器</span>
      <button class="mini-expand" type="button" title="返回主窗口" @click="exitMini">
        <Maximize2 :size="14" />
        返回主窗口
      </button>
    </header>

    <template v-if="track">
      <div class="mini-body">
        <div class="mini-cover" :class="{ playing: player.playing }">
          <CoverImage :src="track.cover" :alt="track.name" rounded="lg" :icon-size="44" />
        </div>

        <div class="mini-info">
          <div class="mini-name truncate" :title="track.name">{{ track.name }}</div>
          <div class="mini-artist truncate" :title="track.artist">{{ track.artist || '未知歌手' }}</div>
        </div>

        <div class="mini-progress">
          <input
            class="mini-range"
            type="range"
            min="0"
            :max="Math.max(player.duration || 0, 1)"
            step="1"
            :value="Math.floor(player.currentTime || 0)"
            aria-label="播放进度"
            @input="onSeek"
          />
          <div class="mini-times tabular">
            <span>{{ formatDuration(player.currentTime) }}</span>
            <span>{{ formatDuration(player.duration) }}</span>
          </div>
        </div>

        <div class="mini-controls">
          <button class="mini-ctrl" type="button" title="上一首" @click="player.prev()">
            <LxIcon name="prevMusic" :size="24" />
          </button>
          <button class="mini-play" type="button" :title="player.playing ? '暂停' : '播放'" @click="player.togglePlay()">
            <Loader2 v-if="player.loadingTrack" :size="24" class="spin" />
            <LxIcon v-else :name="player.playing ? 'pause' : 'play'" :size="25" />
          </button>
          <button class="mini-ctrl" type="button" title="下一首" @click="player.next()">
            <LxIcon name="nextMusic" :size="24" />
          </button>
        </div>

        <div class="mini-foot">
          <button
            class="mini-tool"
            :class="{ liked }"
            type="button"
            :title="isLocal ? '本地歌曲不支持酷狗红心' : liked ? '取消喜欢' : '喜欢'"
            :disabled="likeBusy"
            @click="toggleLike"
          >
            <Heart :size="16" :fill="liked ? 'currentColor' : 'none'" />
            <span>{{ liked ? '已喜欢' : '喜欢' }}</span>
          </button>
          <span class="mini-quality">{{ isLocal ? '本地文件' : player.qualityLabel || '标准音质' }}</span>
          <button class="mini-tool icon-only" type="button" title="切换播放模式" @click="player.cycleMode()">
            <LxIcon :name="modeIcon" :size="18" />
          </button>
        </div>
      </div>
    </template>

    <div v-else class="mini-empty">
      <span class="mini-empty-icon"><AudioLines :size="28" /></span>
      <div class="mini-empty-title">还没有正在播放的歌曲</div>
      <div class="mini-empty-desc">回到主窗口挑一首歌，播放后迷你播放器会一直显示在这里</div>
      <button class="mini-expand primary" type="button" @click="exitMini">
        <Maximize2 :size="14" />
        打开主窗口
      </button>
    </div>
  </div>
</template>

<style scoped>
.mini-root {
  position: relative;
  height: 100vh;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: #161b22;
  color: #f2f5f8;
  user-select: none;
}
.mini-bg {
  position: absolute;
  inset: -60px;
  background-size: cover;
  background-position: center;
  filter: blur(46px) saturate(1.15) brightness(0.55);
  transform: scale(1.18);
  opacity: 0.9;
  pointer-events: none;
}
.mini-bg-fallback {
  position: absolute;
  inset: 0;
  background: rgba(12, 16, 22, 0.62);
  pointer-events: none;
}
.mini-top {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 14px 0;
  flex: none;
}
.mini-brand {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: rgba(242, 245, 248, 0.86);
}
.mini-expand {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 11.5px;
  color: rgba(242, 245, 248, 0.9);
  background: rgba(255, 255, 255, 0.12);
  border: 1px solid rgba(255, 255, 255, 0.14);
  transition: background-color 0.14s ease;
}
.mini-expand:hover {
  background: rgba(255, 255, 255, 0.2);
}
.mini-expand.primary {
  background: var(--accent);
  border-color: transparent;
  color: #fff;
}
.mini-body {
  position: relative;
  z-index: 1;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 8px 26px 18px;
  gap: 14px;
}
.mini-cover {
  width: min(236px, 64vw);
  aspect-ratio: 1 / 1;
  border-radius: 16px;
  overflow: hidden;
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.48), 0 2px 6px rgba(0, 0, 0, 0.3);
  transition: transform 0.35s ease;
  flex: none;
}
.mini-cover.playing {
  transform: scale(1.015);
}
.mini-cover :deep(.cover-image) {
  width: 100%;
  height: 100%;
}
.mini-info {
  width: 100%;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 2px;
}
.mini-name {
  font-size: 17px;
  font-weight: 650;
  color: #fff;
  letter-spacing: 0.01em;
}
.mini-artist {
  font-size: 12.5px;
  color: rgba(242, 245, 248, 0.7);
}
.mini-progress {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.mini-range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.22);
  accent-color: var(--accent);
  cursor: pointer;
  outline: none;
}
.mini-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
  border: 2px solid var(--accent);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
}
.mini-range::-moz-range-thumb {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
  border: 2px solid var(--accent);
}
.mini-times {
  display: flex;
  justify-content: space-between;
  font-size: 10.5px;
  color: rgba(242, 245, 248, 0.62);
}
.mini-controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 24px;
  margin-top: 2px;
}
.mini-ctrl {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.9);
  transition: background-color 0.14s ease, transform 0.12s ease;
}
.mini-ctrl:hover {
  background: rgba(255, 255, 255, 0.12);
}
.mini-ctrl:active {
  transform: scale(0.94);
}
.mini-play {
  width: 54px;
  height: 54px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: #fff;
  color: #1b2027;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
  transition: transform 0.12s ease, background-color 0.14s ease;
}
.mini-play:hover {
  background: #f3f5f7;
  transform: scale(1.03);
}
.mini-play:active {
  transform: scale(0.96);
}
.mini-foot {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 2px;
}
.mini-tool {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 11.5px;
  color: rgba(242, 245, 248, 0.82);
  background: rgba(255, 255, 255, 0.09);
  transition: background-color 0.14s ease, color 0.14s ease;
}
.mini-tool:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.17);
  color: #fff;
}
.mini-tool.icon-only {
  padding: 0 8px;
}
.mini-tool.liked {
  color: #ff7085;
}
.mini-tool:disabled {
  opacity: 0.55;
}
.mini-quality {
  font-size: 10.5px;
  color: rgba(242, 245, 248, 0.55);
  letter-spacing: 0.02em;
}
.mini-empty {
  position: relative;
  z-index: 1;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 10px;
  padding: 24px 32px;
}
.mini-empty-icon {
  width: 56px;
  height: 56px;
  border-radius: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.85);
  margin-bottom: 4px;
}
.mini-empty-title {
  font-size: 15px;
  font-weight: 650;
}
.mini-empty-desc {
  font-size: 12px;
  line-height: 1.65;
  color: rgba(242, 245, 248, 0.65);
  margin-bottom: 6px;
}
</style>
