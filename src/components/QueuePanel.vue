<script setup lang="ts">
import { ListMusic, Trash2, X } from 'lucide-vue-next'
import QueueList from './QueueList.vue'
import { usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
const player = usePlayerStore()
</script>

<template>
  <Transition name="qp">
    <div v-if="ui.queueOpen" class="qp-root">
      <div class="qp-backdrop" @click="ui.queueOpen = false" />
      <aside class="qp-panel" role="dialog" aria-label="播放队列">
        <header class="qp-head">
          <div class="qp-title">
            <ListMusic :size="17" />
            <span>播放队列</span>
            <span class="qp-count tabular">{{ player.queue.length }} 首</span>
          </div>
          <div class="qp-tools">
            <button class="icon-btn" type="button" title="清空队列" :disabled="!player.queue.length" @click="player.clearQueue()">
              <Trash2 :size="16" />
            </button>
            <button class="icon-btn" type="button" title="关闭" @click="ui.queueOpen = false">
              <X :size="17" />
            </button>
          </div>
        </header>
        <div class="qp-body">
          <QueueList />
        </div>
      </aside>
    </div>
  </Transition>
</template>

<style scoped>
.qp-root {
  position: fixed;
  inset: 0;
  z-index: 900;
  pointer-events: none;
}
.qp-backdrop {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  bottom: var(--player-h);
  pointer-events: auto;
}
.qp-panel {
  position: absolute;
  right: 16px;
  bottom: calc(var(--player-h) + 12px);
  width: 364px;
  max-width: calc(100vw - 32px);
  max-height: min(62vh, 560px);
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  pointer-events: auto;
  overflow: hidden;
}
.qp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 10px 10px 14px;
  border-bottom: 1px solid var(--border-soft);
  flex: none;
}
.qp-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13.5px;
  font-weight: 600;
}
.qp-title svg {
  color: var(--accent-text);
}
.qp-count {
  font-weight: 400;
  font-size: 12px;
  color: var(--text-3);
}
.qp-tools {
  display: flex;
  gap: 2px;
}
.qp-body {
  flex: 1;
  min-height: 120px;
  overflow-y: auto;
  padding: 4px 6px 8px;
}
.qp-enter-active,
.qp-leave-active {
  transition: opacity 0.16s var(--ease);
}
.qp-enter-active .qp-panel,
.qp-leave-active .qp-panel {
  transition: transform 0.18s var(--ease), opacity 0.18s var(--ease);
}
.qp-enter-from,
.qp-leave-to {
  opacity: 0;
}
.qp-enter-from .qp-panel,
.qp-leave-to .qp-panel {
  transform: translateY(8px) scale(0.985);
  opacity: 0;
}
</style>
