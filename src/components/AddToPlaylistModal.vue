<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Check, ListMusic, Loader2, X } from 'lucide-vue-next'
import { api } from '@/api'
import CoverImage from './CoverImage.vue'
import { useUiStore } from '@/stores/ui'
import { useUserStore } from '@/stores/user'

const ui = useUiStore()
const user = useUserStore()
const addingId = ref('')

const visible = computed(() => Boolean(ui.addTrack))
const candidates = computed(() => {
  const list = user.createdPlaylists.length ? user.createdPlaylists : user.playlists
  return list.filter((p) => p.listid)
})

watch(
  () => ui.addTrack,
  (track) => {
    if (track && user.loggedIn) user.loadPlaylists()
  }
)

function close() {
  if (addingId.value) return
  ui.closeAddToPlaylist()
}

async function choose(listid: string, name: string) {
  if (!ui.addTrack || addingId.value) return
  addingId.value = listid
  try {
    const r = await api.addTrackToPlaylist(listid, ui.addTrack)
    if (r.ok) {
      ui.toast(`已添加到「${name}」`, 'success')
      ui.closeAddToPlaylist()
    } else {
      ui.toast(r.message || '添加失败，请稍后再试', 'error')
    }
  } catch (e: any) {
    ui.toast(e?.message || '添加失败，请稍后再试', 'error')
  } finally {
    addingId.value = ''
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="visible && ui.addTrack" class="modal-root" @click.self="close">
        <div class="modal-card" role="dialog" aria-modal="true" aria-label="添加到歌单">
          <header class="modal-head">
            <div class="mh-title">
              <ListMusic :size="18" class="mh-icon" />
              <div>
                <h3>添加到歌单</h3>
                <p class="truncate">{{ ui.addTrack.name }} — {{ ui.addTrack.artist }}</p>
              </div>
            </div>
            <button class="icon-btn" type="button" title="关闭" @click="close">
              <X :size="18" />
            </button>
          </header>

          <div class="modal-body">
            <p v-if="!candidates.length" class="modal-empty">
              还没有可以添加的自建歌单。可以在「酷狗概念版」App 里新建一个歌单，它会自动同步到这里。
            </p>
            <button
              v-for="p in candidates"
              :key="p.listid"
              class="pl-row"
              type="button"
              :disabled="Boolean(addingId)"
              @click="choose(p.listid, p.name)"
            >
              <div class="pl-thumb">
                <CoverImage :src="p.cover" :alt="p.name" rounded="sm" :icon-size="16" />
              </div>
              <div class="pl-info">
                <span class="pl-title truncate">{{ p.name }}</span>
                <span class="pl-meta">{{ p.songCount ? `${p.songCount} 首歌曲` : '歌单' }}</span>
              </div>
              <Loader2 v-if="addingId === p.listid" :size="17" class="spin pl-state" />
              <Check v-else :size="16" class="pl-state pl-check" />
            </button>
          </div>

          <footer class="modal-foot">
            <span>登录后可同步到酷狗账号 · 仅支持自己创建的歌单</span>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal-root {
  position: fixed;
  inset: 0;
  z-index: 1500;
  background: var(--backdrop);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.modal-card {
  width: min(420px, 100%);
  max-height: min(76vh, 620px);
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}
.modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 16px 14px 14px 18px;
  border-bottom: 1px solid var(--border-soft);
}
.mh-title {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
}
.mh-icon {
  margin-top: 3px;
  color: var(--accent-text);
  flex: none;
}
.mh-title h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
.mh-title p {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--text-3);
  max-width: 300px;
}
.modal-body {
  padding: 8px;
  overflow-y: auto;
  min-height: 120px;
}
.modal-empty {
  margin: 0;
  padding: 22px 18px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-2);
}
.pl-row {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  text-align: left;
  transition: background-color 0.12s var(--ease);
}
.pl-row:hover:not(:disabled) {
  background: var(--surface-hover);
}
.pl-thumb {
  width: 42px;
  height: 42px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  flex: none;
}
.pl-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.pl-title {
  font-size: 13.5px;
  font-weight: 500;
}
.pl-meta {
  font-size: 12px;
  color: var(--text-3);
}
.pl-state {
  flex: none;
  color: var(--text-3);
  opacity: 0;
  transition: opacity 0.12s var(--ease);
}
.pl-check {
  color: var(--accent-text);
}
.pl-row:hover .pl-state,
.pl-state.spin {
  opacity: 1;
}
.modal-foot {
  padding: 10px 18px;
  border-top: 1px solid var(--border-soft);
  font-size: 11.5px;
  color: var(--text-3);
  background: var(--surface-2);
}
.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.16s var(--ease);
}
.modal-enter-active .modal-card,
.modal-leave-active .modal-card {
  transition: transform 0.18s var(--ease);
}
.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}
.modal-enter-from .modal-card,
.modal-leave-to .modal-card {
  transform: translateY(8px) scale(0.98);
}
</style>