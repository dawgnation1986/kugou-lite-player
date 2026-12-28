<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Clock3, Cloud, History, Laptop, LogIn, Play, RefreshCw, Trash2, TriangleAlert } from 'lucide-vue-next'
import type { Track } from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import EqualizerBars from '@/components/EqualizerBars.vue'
import TrackList from '@/components/TrackList.vue'
import { formatDuration, formatPlayedAt } from '@/utils/format'
import { usePlayerStore, type HistoryEntry } from '@/stores/player'
import { useUserStore } from '@/stores/user'
import { useUiStore } from '@/stores/ui'

const router = useRouter()
const player = usePlayerStore()
const user = useUserStore()
const ui = useUiStore()

const tab = ref<'local' | 'cloud'>('local')

const localEntries = computed<HistoryEntry[]>(() => player.localHistory || [])
const localTracks = computed<Track[]>(() => localEntries.value.map((h) => h.track))
const cloudTracks = computed<Track[]>(() => user.cloudHistory || [])

function playLocal(index: number) {
  if (!localTracks.value.length) return
  player.playList(localTracks.value, index)
}

function playCloudAll() {
  if (!cloudTracks.value.length) return
  player.playList(cloudTracks.value, 0)
}

function clearLocal() {
  if (!localEntries.value.length) return
  player.clearLocalHistory()
  ui.toast('本机播放记录已清空', 'info', 1800)
}

function goLogin() {
  router.push({ name: 'login', query: { redirect: '/history' } })
}

function refreshCloud() {
  if (!user.loggedIn) return
  user.loadCloudHistory(true)
}

watch(tab, (t) => {
  if (t === 'cloud' && user.loggedIn) user.loadCloudHistory()
})

onMounted(() => {
  if (tab.value === 'cloud' && user.loggedIn) user.loadCloudHistory()
})
</script>

<template>
  <div class="page history-view">
    <header class="page-head">
      <div>
        <h1 class="page-title">最近播放</h1>
        <p class="page-sub">本机记录保存在这台电脑上；登录后播放过的歌曲还会同步到酷狗概念版的听歌历史</p>
      </div>
    </header>

    <div class="lib-tabs" role="tablist">
      <button class="lib-tab" :class="{ active: tab === 'local' }" type="button" role="tab" @click="tab = 'local'">
        <Laptop :size="15" />
        本机记录
        <span class="tab-count tabular">{{ localEntries.length }}</span>
      </button>
      <button class="lib-tab" :class="{ active: tab === 'cloud' }" type="button" role="tab" @click="tab = 'cloud'">
        <Cloud :size="15" />
        云端历史
        <span v-if="user.loggedIn" class="tab-count tabular">{{ cloudTracks.length }}</span>
      </button>
      <button
        v-if="tab === 'local' && localEntries.length"
        class="btn btn-ghost btn-sm clear-btn"
        type="button"
        @click="clearLocal"
      >
        <Trash2 :size="13" />
        清空记录
      </button>
      <button
        v-if="tab === 'cloud' && user.loggedIn"
        class="btn btn-ghost btn-sm clear-btn"
        type="button"
        :disabled="user.cloudHistoryLoading"
        @click="refreshCloud"
      >
        <RefreshCw :size="13" :class="{ spin: user.cloudHistoryLoading }" />
        刷新
      </button>
    </div>

    <!-- 本机记录 -->
    <template v-if="tab === 'local'">
      <template v-if="localEntries.length">
        <div class="local-toolbar">
          <button class="btn btn-primary btn-sm" type="button" @click="playLocal(0)">
            <Play :size="13" fill="currentColor" :stroke-width="0" />
            播放全部
          </button>
          <span class="toolbar-hint">最近 {{ localEntries.length }} 条，重复播放的歌只保留最新一次</span>
        </div>
        <div class="local-list">
          <div
            v-for="(h, i) in localEntries"
            :key="h.track.hash"
            class="lh-row"
            :class="{ current: player.currentTrack?.hash === h.track.hash }"
            role="button"
            tabindex="0"
            :title="`播放 ${h.track.name} - ${h.track.artist}`"
            @click="playLocal(i)"
            @keydown.enter.prevent="playLocal(i)"
          >
            <div class="lh-idx">
              <EqualizerBars v-if="player.currentTrack?.hash === h.track.hash" :playing="player.playing" />
              <span v-else class="tabular">{{ i + 1 }}</span>
            </div>
            <div class="lh-cover">
              <CoverImage :src="h.track.cover" :alt="h.track.name" rounded="sm" :icon-size="16" />
            </div>
            <div class="lh-text">
              <div class="lh-name truncate">
                {{ h.track.name }}
                <span v-if="h.track.vip" class="badge-vip">VIP</span>
              </div>
              <div class="lh-artist truncate">{{ h.track.artist }}<template v-if="h.track.album"> · {{ h.track.album }}</template></div>
            </div>
            <div class="lh-time">
              <Clock3 :size="12" />
              <span>{{ formatPlayedAt(h.playedAt) }}</span>
            </div>
            <div class="lh-dur tabular">{{ formatDuration(h.track.duration) }}</div>
          </div>
        </div>
      </template>
      <div v-else class="state-box">
        <span class="state-icon"><History :size="24" /></span>
        <h3>还没有播放记录</h3>
        <p>去发现页或搜索里点一首歌，听过之后就会出现在这里。</p>
        <RouterLink to="/" class="btn btn-primary">
          <Play :size="14" fill="currentColor" :stroke-width="0" />
          去发现音乐
        </RouterLink>
      </div>
    </template>

    <!-- 云端历史 -->
    <template v-else>
      <div v-if="!user.loggedIn" class="state-box">
        <span class="state-icon"><Cloud :size="24" /></span>
        <h3>登录后同步云端历史</h3>
        <p>登录酷狗账号后，这里会显示你在酷狗概念版里的听歌历史；本机播放的歌曲也会自动上传。</p>
        <button class="btn btn-primary" type="button" @click="goLogin">
          <LogIn :size="15" />
          去登录
        </button>
      </div>

      <template v-else>
        <div class="cloud-note">
          <Cloud :size="14" />
          <span>播放歌曲时会自动上报到概念版听歌历史（每次切歌后同步一次，只上报带歌曲 ID 的曲目）。</span>
        </div>

        <div v-if="user.cloudError" class="error-banner">
          <TriangleAlert :size="16" />
          <div>
            <div class="selectable">{{ user.cloudError }}</div>
            <button class="link-btn retry-link" type="button" @click="refreshCloud">重试</button>
          </div>
        </div>

        <TrackList :tracks="cloudTracks" :loading="user.cloudHistoryLoading && !cloudTracks.length" :skeleton-count="10">
          <template #empty>
            <div class="state-box">
              <span class="state-icon"><Cloud :size="24" /></span>
              <h3>云端历史还是空的</h3>
              <p>在这台电脑上播放几首歌，或者在酷狗概念版里听一会儿，再回来这里刷新看看。</p>
              <RouterLink to="/" class="btn btn-primary">去听歌</RouterLink>
            </div>
          </template>
        </TrackList>

        <div v-if="cloudTracks.length" class="more-wrap">
          <button class="btn btn-primary btn-sm" type="button" @click="playCloudAll">
            <Play :size="13" fill="currentColor" :stroke-width="0" />
            播放全部云端历史
          </button>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.lib-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  border-bottom: 1px solid var(--border-soft);
  margin-bottom: 16px;
}
.lib-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 38px;
  padding: 0 14px;
  margin-bottom: -1px;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text-2);
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  transition: color 0.13s var(--ease), background-color 0.13s var(--ease);
}
.lib-tab:hover {
  color: var(--text);
  background: var(--surface-hover);
}
.lib-tab.active {
  color: var(--accent-text);
  font-weight: 600;
}
.lib-tab.active::after {
  content: '';
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 0;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--accent);
}
.tab-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 18px;
  padding: 0 5px;
  border-radius: 99px;
  font-size: 11px;
  font-weight: 500;
  color: var(--text-2);
  background: var(--surface-3);
}
.lib-tab.active .tab-count {
  color: var(--accent-text);
  background: var(--accent-soft);
}
.clear-btn {
  margin-left: auto;
}
.local-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}
.toolbar-hint {
  font-size: 12px;
  color: var(--text-3);
}
.local-list {
  display: flex;
  flex-direction: column;
}
.lh-row {
  display: grid;
  grid-template-columns: 30px 40px minmax(0, 1fr) 110px 46px;
  align-items: center;
  column-gap: 12px;
  min-height: 56px;
  padding: 6px 10px;
  margin: 0 -10px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background-color 0.12s var(--ease);
}
.lh-row:hover {
  background: var(--surface-hover);
}
.lh-row.current {
  background: var(--accent-softer);
}
.lh-idx {
  display: flex;
  justify-content: center;
  font-size: 12px;
  color: var(--text-3);
}
.lh-cover {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  box-shadow: var(--shadow-sm);
}
.lh-text {
  min-width: 0;
}
.lh-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text);
}
.lh-row.current .lh-name {
  color: var(--accent-text);
  font-weight: 600;
}
.lh-artist {
  margin-top: 2px;
  font-size: 12px;
  color: var(--text-3);
}
.lh-time {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}
.lh-dur {
  font-size: 12.5px;
  color: var(--text-3);
  text-align: right;
}
.cloud-note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 9px 12px;
  margin-bottom: 12px;
  border-radius: var(--radius-md);
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--text-2);
}
.cloud-note svg {
  flex: none;
  margin-top: 2px;
  color: var(--accent-text);
}
.retry-link {
  margin-top: 2px;
}
.more-wrap {
  display: flex;
  justify-content: center;
  padding: 18px 0 4px;
}
@media (max-width: 760px) {
  .lh-row {
    grid-template-columns: 26px 40px minmax(0, 1fr) 46px;
  }
  .lh-time {
    display: none;
  }
}
</style>