<script setup lang="ts">
import { ListMusic, X } from 'lucide-vue-next'
import EqualizerBars from './EqualizerBars.vue'
import { formatDuration } from '@/utils/format'
import { usePlayerStore } from '@/stores/player'

const player = usePlayerStore()
</script>

<template>
  <div v-if="!player.queue.length" class="queue-empty">
    <ListMusic :size="26" :stroke-width="1.5" />
    <p>播放队列还是空的</p>
    <span>在歌单或搜索结果里点一首歌，这里就会出现它</span>
  </div>
  <div v-else class="queue-list">
    <div
      v-for="(t, i) in player.queue"
      :key="`${t.hash}-${i}`"
      class="q-row"
      :class="{ current: i === player.currentIndex }"
      role="button"
      tabindex="0"
      :title="`播放 ${t.name}`"
      @click="player.playAt(i, { autoplay: true })"
      @keydown.enter.prevent="player.playAt(i, { autoplay: true })"
    >
      <div class="q-idx">
        <EqualizerBars v-if="i === player.currentIndex" :playing="player.playing" />
        <span v-else class="tabular">{{ i + 1 }}</span>
      </div>
      <div class="q-text">
        <div class="q-name truncate">{{ t.name }}</div>
        <div class="q-artist truncate">{{ t.artist }}</div>
      </div>
      <span class="q-dur tabular">{{ formatDuration(t.duration) }}</span>
      <button class="q-remove" type="button" title="从队列移除" @click.stop="player.removeFromQueue(i)">
        <X :size="14" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.queue-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 34px 24px;
  text-align: center;
  color: var(--text-3);
}
.queue-empty p {
  margin: 4px 0 0;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text-2);
}
.queue-empty span {
  font-size: 12px;
  max-width: 240px;
  line-height: 1.6;
}
.queue-list {
  display: flex;
  flex-direction: column;
  padding: 4px 0;
}
.q-row {
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr) 42px 26px;
  align-items: center;
  column-gap: 8px;
  min-height: 46px;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background-color 0.12s var(--ease);
}
.q-row:hover {
  background: var(--surface-hover);
}
.q-row.current {
  background: var(--accent-softer);
}
.q-idx {
  display: flex;
  justify-content: center;
  font-size: 12px;
  color: var(--text-3);
}
.q-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.q-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
}
.q-row.current .q-name {
  color: var(--accent-text);
  font-weight: 600;
}
.q-artist {
  font-size: 11.5px;
  color: var(--text-3);
}
.q-dur {
  font-size: 11.5px;
  color: var(--text-3);
  text-align: right;
}
.q-remove {
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  color: var(--text-3);
  opacity: 0;
  transition: opacity 0.12s var(--ease), background-color 0.12s var(--ease), color 0.12s var(--ease);
}
.q-row:hover .q-remove,
.q-remove:focus-visible {
  opacity: 1;
}
.q-remove:hover {
  background: var(--surface-3);
  color: var(--danger);
}
</style>
