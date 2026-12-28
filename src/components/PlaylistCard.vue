<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { Headphones, Loader2, Play } from 'lucide-vue-next'
import { api, type Playlist } from '@/api'
import CoverImage from './CoverImage.vue'
import { formatCount } from '@/utils/format'
import { usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'

const props = withDefaults(defineProps<{ playlist: Playlist; showAuthor?: boolean }>(), { showAuthor: true })
const router = useRouter()
const player = usePlayerStore()
const ui = useUiStore()
const loading = ref(false)

function open() {
  const p = props.playlist
  router.push({
    name: 'playlist',
    params: { id: p.gid || p.id || p.listid },
    query: { listid: p.listid || undefined, name: p.name },
  })
}

async function playAll() {
  if (loading.value) return
  const p = props.playlist
  loading.value = true
  try {
    const r = await api.playlist(p.gid || p.id || p.listid, { listid: p.listid || undefined, name: p.name })
    if (r.tracks && r.tracks.length) player.playList(r.tracks, 0)
    else ui.toast('这个歌单里暂时没有可播放的歌曲', 'info')
  } catch (e: any) {
    ui.toast(e?.message || '读取歌单失败，请稍后再试', 'error')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <article class="pl-card">
    <div class="pl-cover" @click="open">
      <CoverImage :src="playlist.cover" :alt="playlist.name" rounded="lg" :icon-size="30" />
      <span v-if="playlist.playCount > 0" class="pl-count">
        <Headphones :size="12" />
        <span class="tabular">{{ formatCount(playlist.playCount) }}</span>
      </span>
      <button class="pl-play" type="button" :title="`播放「${playlist.name}」`" :disabled="loading" @click.stop="playAll">
        <Loader2 v-if="loading" :size="18" class="spin" />
        <Play v-else :size="18" fill="currentColor" :stroke-width="0" />
      </button>
    </div>
    <button class="pl-name clamp-2" type="button" :title="playlist.name" @click="open">{{ playlist.name }}</button>
    <div v-if="showAuthor" class="pl-author truncate">
      {{ playlist.author || '酷狗音乐' }}
      <template v-if="playlist.songCount"> · {{ playlist.songCount }} 首</template>
    </div>
  </article>
</template>

<style scoped>
.pl-card {
  min-width: 0;
}
.pl-cover {
  position: relative;
  aspect-ratio: 1 / 1;
  border-radius: var(--radius-lg);
  overflow: hidden;
  cursor: pointer;
  box-shadow: var(--shadow-sm);
  background: var(--surface-3);
  transition: transform 0.18s var(--ease), box-shadow 0.18s var(--ease);
}
.pl-cover :deep(img) {
  transition: transform 0.35s var(--ease);
}
.pl-card:hover .pl-cover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-md);
}
.pl-card:hover .pl-cover :deep(img) {
  transform: scale(1.035);
}
.pl-count {
  position: absolute;
  top: 8px;
  right: 8px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 22px;
  padding: 0 7px;
  border-radius: 99px;
  font-size: 11px;
  color: #fff;
  background: rgba(14, 20, 26, 0.58);
  backdrop-filter: blur(6px);
}
.pl-play {
  position: absolute;
  right: 10px;
  bottom: 10px;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--accent-contrast);
  background: var(--accent);
  box-shadow: 0 3px 10px rgba(10, 40, 60, 0.28);
  opacity: 0;
  transform: translateY(4px);
  transition: opacity 0.16s var(--ease), transform 0.16s var(--ease), background-color 0.14s var(--ease);
}
.pl-play:hover {
  background: var(--accent-hover);
}
.pl-card:hover .pl-play,
.pl-play:focus-visible {
  opacity: 1;
  transform: translateY(0);
}
.pl-name {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin-top: 9px;
  width: 100%;
  text-align: left;
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.42;
  color: var(--text);
  border-radius: var(--radius-sm);
}
.pl-name:hover {
  color: var(--accent-text);
}
.pl-author {
  margin-top: 3px;
  font-size: 12px;
  color: var(--text-3);
}
@media (hover: none) {
  .pl-play {
    opacity: 1;
    transform: none;
  }
}
</style>