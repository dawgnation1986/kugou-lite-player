<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router'
import { FolderPlus, Heart, ListPlus } from 'lucide-vue-next'
import type { Track } from '@/api'
import CoverImage from './CoverImage.vue'
import EqualizerBars from './EqualizerBars.vue'
import { formatDuration } from '@/utils/format'
import { usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'
import { useUserStore } from '@/stores/user'

const props = withDefaults(
  defineProps<{
    tracks: Track[]
    showAlbum?: boolean
    showCover?: boolean
    showHeader?: boolean
    loading?: boolean
    skeletonCount?: number
  }>(),
  { showAlbum: true, showCover: true, showHeader: true, loading: false, skeletonCount: 8 }
)

const player = usePlayerStore()
const ui = useUiStore()
const user = useUserStore()
const router = useRouter()
const route = useRoute()

function isCurrent(track: Track): boolean {
  return player.currentTrack?.hash === track.hash
}
function isPlaying(track: Track): boolean {
  return player.playing && isCurrent(track)
}
function playFrom(index: number) {
  player.playList(props.tracks, index)
}
function onPlayNext(track: Track) {
  player.playNext(track)
}
function onAdd(track: Track) {
  if (!user.loggedIn) {
    ui.toast('请先登录，然后再把歌曲添加到歌单', 'info')
    router.push({ name: 'login', query: { redirect: route.fullPath } })
    return
  }
  ui.openAddToPlaylist(track)
}
async function onLike(track: Track) {
  if (!user.loggedIn) {
    ui.toast('请先登录酷狗账号，再喜欢歌曲', 'info')
    router.push({ name: 'login', query: { redirect: route.fullPath } })
    return
  }
  const r = await user.toggleLike(track)
  if (r.ok) {
    ui.toast(r.liked ? `已喜欢「${track.name}」，同步到酷狗「我喜欢」` : `已取消喜欢「${track.name}」`, 'success', 2000)
  } else if (r.message && r.message !== 'NOT_LOGGED_IN') {
    ui.toast(r.message, 'error', 3600)
  }
}
</script>

<template>
  <div class="track-list" :class="{ 'no-album': !showAlbum, 'no-cover': !showCover }">
    <div v-if="showHeader && !loading && tracks.length" class="tl-head">
      <span class="c-idx">#</span>
      <span>标题</span>
      <span v-if="showAlbum" class="c-album">专辑</span>
      <span class="c-dur">时长</span>
      <span class="c-act"></span>
    </div>

    <template v-if="loading">
      <div v-for="n in skeletonCount" :key="n" class="tl-row skeleton-row">
        <div class="c-idx skeleton sk-idx" />
        <div class="c-title">
          <div v-if="showCover" class="skeleton sk-cover" />
          <div class="sk-lines">
            <div class="skeleton sk-line" :style="{ width: `${46 + ((n * 17) % 34)}%` }" />
            <div class="skeleton sk-line sm" :style="{ width: `${24 + ((n * 11) % 18)}%` }" />
          </div>
        </div>
        <div v-if="showAlbum" class="c-album skeleton sk-line sm" />
        <div class="c-dur skeleton sk-line sm sk-dur" />
        <div class="c-act" />
      </div>
    </template>

    <template v-else>
      <div
        v-for="(t, i) in tracks"
        :key="`${t.hash}-${i}`"
        class="tl-row"
        :class="{ current: isCurrent(t), playing: isPlaying(t), 'is-liked': user.isLiked(t) }"
        role="button"
        tabindex="0"
        :title="`播放 ${t.name} - ${t.artist}`"
        @click="playFrom(i)"
        @keydown.enter.prevent="playFrom(i)"
      >
        <div class="c-idx">
          <EqualizerBars v-if="isCurrent(t)" :playing="isPlaying(t)" />
          <span v-else class="idx-num tabular">{{ i + 1 }}</span>
        </div>
        <div class="c-title">
          <CoverImage v-if="showCover" class="row-cover" :src="t.cover" :alt="t.name" rounded="sm" :icon-size="16" />
          <div class="row-text">
            <div class="row-name">
              <span class="name-text truncate">{{ t.name }}</span>
              <span v-if="t.vip" class="badge-vip">VIP</span>
              <span v-if="isCurrent(t) && player.trial" class="trial-chip">试听</span>
            </div>
            <div class="row-artist truncate">{{ t.artist }}</div>
          </div>
        </div>
        <div v-if="showAlbum" class="c-album truncate" :title="t.album">{{ t.album || '—' }}</div>
        <div class="c-dur tabular">{{ formatDuration(t.duration) }}</div>
        <div class="c-act">
          <button
            class="row-act like-act"
            :class="{ liked: user.isLiked(t) }"
            type="button"
            :title="user.isLiked(t) ? '取消喜欢' : '喜欢（红心，同步到酷狗「我喜欢」）'"
            :disabled="user.isLikeBusy(t)"
            @click.stop="onLike(t)"
          >
            <Loader2 v-if="user.isLikeBusy(t)" :size="15" class="spin" />
            <Heart v-else :size="16" :fill="user.isLiked(t) ? 'currentColor' : 'none'" />
          </button>
          <button class="row-act" type="button" title="下一首播放" @click.stop="onPlayNext(t)">
            <ListPlus :size="16" />
          </button>
          <button class="row-act" type="button" title="添加到歌单" @click.stop="onAdd(t)">
            <FolderPlus :size="16" />
          </button>
        </div>
      </div>
      <slot v-if="!tracks.length" name="empty" />
    </template>
  </div>
</template>

<style scoped>
.track-list {
  --col-idx: 34px;
  --col-dur: 50px;
  --col-act: 90px;
  --tl-cols: var(--col-idx) minmax(0, 1fr) minmax(110px, 0.42fr) var(--col-dur) var(--col-act);
  min-width: 0;
}
.track-list.no-album {
  --tl-cols: var(--col-idx) minmax(0, 1fr) var(--col-dur) var(--col-act);
}
.tl-head,
.tl-row {
  display: grid;
  grid-template-columns: var(--tl-cols);
  align-items: center;
  column-gap: 12px;
  padding: 0 10px;
  margin: 0 -10px;
}
.tl-head {
  height: 34px;
  font-size: 12px;
  color: var(--text-3);
  border-bottom: 1px solid var(--border-soft);
  margin-bottom: 4px;
}
.tl-row {
  min-height: 56px;
  padding-top: 6px;
  padding-bottom: 6px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background-color 0.12s var(--ease);
  outline-offset: -2px;
}
.track-list.no-cover .tl-row {
  min-height: 48px;
  padding-top: 4px;
  padding-bottom: 4px;
}
.tl-row:hover {
  background: var(--surface-hover);
}
.tl-row.current {
  background: var(--accent-softer);
}
.tl-row.current:hover {
  background: var(--accent-soft);
}
.c-idx {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12.5px;
  color: var(--text-3);
}
.c-title {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}
.row-cover {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  box-shadow: var(--shadow-sm);
  flex: none;
}
.row-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.row-name {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text);
}
.name-text {
  min-width: 0;
}
.tl-row.current .name-text {
  color: var(--accent-text);
  font-weight: 600;
}
.trial-chip {
  display: inline-flex;
  align-items: center;
  height: 16px;
  padding: 0 4px;
  border-radius: 3px;
  font-size: 10px;
  line-height: 1;
  color: var(--accent-text);
  background: var(--accent-soft);
  flex: none;
}
.row-artist {
  font-size: 12px;
  color: var(--text-3);
  line-height: 1.35;
}
.c-album {
  font-size: 12.5px;
  color: var(--text-2);
}
.c-dur {
  font-size: 12.5px;
  color: var(--text-3);
  text-align: right;
}
.c-act {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
  opacity: 0;
  transition: opacity 0.12s var(--ease);
}
.tl-row:hover .c-act,
.tl-row:focus-within .c-act,
.tl-row.current .c-act {
  opacity: 1;
}
.row-act {
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  color: var(--text-3);
  transition: background-color 0.12s var(--ease), color 0.12s var(--ease);
}
.row-act:hover {
  background: var(--surface-3);
  color: var(--accent-text);
}
.row-act.like-act.liked {
  color: #ff4d6a;
}
.row-act.like-act.liked:hover {
  color: #ff4d6a;
  background: rgba(255, 77, 106, 0.12);
}
.row-act:disabled {
  cursor: default;
  opacity: 0.7;
}
.tl-row.is-liked .c-act {
  opacity: 1;
}
.track-list:not(.no-album) .c-act {
  margin-right: -6px;
}
/* 骨架 */
.skeleton-row {
  cursor: default;
}
.skeleton-row:hover {
  background: transparent;
}
.sk-idx {
  width: 16px;
  height: 12px;
  justify-self: center;
}
.sk-cover {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-sm);
  flex: none;
}
.sk-lines {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}
.sk-line {
  height: 12px;
  border-radius: 3px;
}
.sk-line.sm {
  height: 10px;
}
.sk-dur {
  width: 32px;
  margin-left: auto;
}
@media (max-width: 980px) {
  .c-album {
    display: none;
  }
  .tl-head,
  .tl-row {
    grid-template-columns: var(--col-idx) minmax(0, 1fr) var(--col-dur) var(--col-act);
  }
}
</style>