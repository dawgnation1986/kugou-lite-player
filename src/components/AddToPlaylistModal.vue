<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Check, Heart, ListMusic, Loader2, Plus, X } from 'lucide-vue-next'
import { api, type Playlist } from '@/api'
import CoverImage from './CoverImage.vue'
import { useUiStore } from '@/stores/ui'
import { useUserStore } from '@/stores/user'

const ui = useUiStore()
const user = useUserStore()

const selected = ref<string[]>([])
const submitting = ref(false)
const doneCount = ref(0)
const newOpen = ref(false)
const newName = ref('')
const creating = ref(false)
const newInput = ref<HTMLInputElement | null>(null)
const newError = ref('')

const visible = computed(() => Boolean(ui.addTrack))
const candidates = computed(() => {
  const list = (user.createdPlaylists.length ? user.createdPlaylists : user.playlists).filter((p) => p.listid)
  const seen = new Set<string>()
  return list.filter((p) => {
    const id = String(p.listid)
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
})

function isLikePlaylist(p: Playlist): boolean {
  return p.name === '我喜欢'
}

const selectedPlaylists = computed(() => candidates.value.filter((p) => selected.value.includes(String(p.listid))))
const allSelected = computed(() => candidates.value.length > 0 && selected.value.length === candidates.value.length)
const total = computed(() => selectedPlaylists.value.length)

watch(
  () => ui.addTrack,
  (track) => {
    if (track) {
      selected.value = []
      submitting.value = false
      doneCount.value = 0
      newOpen.value = false
      newName.value = ''
      newError.value = ''
      if (user.loggedIn) {
        user.loadPlaylists()
        user.loadLikes()
      }
    }
  }
)

function close() {
  if (submitting.value || creating.value) return
  ui.closeAddToPlaylist()
}

function toggle(p: Playlist) {
  if (submitting.value) return
  const id = String(p.listid)
  if (selected.value.includes(id)) selected.value = selected.value.filter((x) => x !== id)
  else selected.value = [...selected.value, id]
}

function toggleAll() {
  if (submitting.value) return
  if (allSelected.value) selected.value = []
  else selected.value = candidates.value.map((p) => String(p.listid))
}

function openCreate() {
  newOpen.value = true
  newError.value = ''
  nextTick(() => newInput.value?.focus())
}

async function createPlaylist() {
  const name = newName.value.trim()
  if (!name) {
    newError.value = '先写个歌单名'
    newInput.value?.focus()
    return
  }
  if (creating.value) return
  creating.value = true
  newError.value = ''
  try {
    const r = await api.createPlaylist(name)
    if (!r.ok) {
      newError.value = r.message || '新建歌单失败'
      return
    }
    await user.loadPlaylists(true)
    const hit = user.createdPlaylists.find((p) => r.listid ? String(p.listid) === String(r.listid) : p.name === name)
    if (hit) {
      const id = String(hit.listid)
      if (!selected.value.includes(id)) selected.value = [...selected.value, id]
    }
    newName.value = ''
    newOpen.value = false
    ui.toast(`歌单「${name}」已创建`, 'success', 2200)
  } catch (e: any) {
    newError.value = e?.message || '新建歌单失败'
  } finally {
    creating.value = false
  }
}

async function submit() {
  if (!ui.addTrack || submitting.value || !selectedPlaylists.value.length) return
  const track = ui.addTrack
  submitting.value = true
  doneCount.value = 0
  const okNames: string[] = []
  const failed: string[] = []
  const targets = selectedPlaylists.value.slice()
  for (const p of targets) {
    doneCount.value = okNames.length
    try {
      if (isLikePlaylist(p)) {
        if (user.isLiked(track)) {
          okNames.push(p.name)
          continue
        }
        const r = await user.toggleLike(track)
        if (r.ok) okNames.push(p.name)
        else failed.push(`${p.name}${r.message ? '：' + r.message : ''}`)
      } else {
        const r = await api.addTrackToPlaylist(p.listid, track)
        if (r.ok) {
          okNames.push(p.name)
          p.songCount = Number(p.songCount || 0) + 1
        } else {
          failed.push(`${p.name}${r.message ? '：' + r.message : ''}`)
        }
      }
    } catch (e: any) {
      failed.push(`${p.name}${e?.message ? '：' + e.message : ''}`)
    }
  }
  doneCount.value = okNames.length
  submitting.value = false

  if (!failed.length) {
    if (okNames.length === 1) ui.toast(`已添加到「${okNames[0]}」`, 'success')
    else ui.toast(`已添加到 ${okNames.length} 个歌单：${okNames.join('、')}`, 'success', 3200)
    ui.closeAddToPlaylist()
    return
  }
  if (okNames.length) {
    ui.toast(`已添加 ${okNames.length} 个，失败 ${failed.length} 个：${failed[0]}`, 'warning', 4200)
    selected.value = selected.value.filter((id) => {
      const p = candidates.value.find((x) => String(x.listid) === id)
      return p ? failed.some((f) => f.startsWith(p.name)) : false
    })
  } else {
    ui.toast(failed[0] || '添加失败，请稍后再试', 'error', 4200)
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
            <button class="icon-btn" type="button" title="关闭" :disabled="submitting" @click="close">
              <X :size="18" />
            </button>
          </header>

          <div v-if="candidates.length" class="sel-bar">
            <button class="sel-all" type="button" :disabled="submitting" @click="toggleAll">
              <span class="ck" :class="{ on: allSelected }">
                <Check v-if="allSelected" :size="12" :stroke-width="3" />
              </span>
              <span>全选</span>
            </button>
            <span class="sel-count">已选 <b class="tabular">{{ total }}</b> 个歌单</span>
            <button class="new-btn" type="button" :disabled="submitting" @click="openCreate">
              <Plus :size="14" />
              新建歌单
            </button>
          </div>

          <div v-if="newOpen" class="new-box">
            <input
              ref="newInput"
              v-model="newName"
              class="new-input"
              type="text"
              maxlength="40"
              placeholder="新歌单名称，例如：通勤循环"
              :disabled="creating"
              @keydown.enter.prevent="createPlaylist"
            />
            <button class="new-submit" type="button" :disabled="creating || !newName.trim()" @click="createPlaylist">
              <Loader2 v-if="creating" :size="14" class="spin" />
              <span v-else>创建</span>
            </button>
            <button class="new-cancel" type="button" :disabled="creating" @click="newOpen = false">取消</button>
            <p v-if="newError" class="new-err">{{ newError }}</p>
          </div>

          <div class="modal-body">
            <p v-if="!candidates.length" class="modal-empty">
              还没有可以添加的自建歌单。点上面的「新建歌单」，或到「酷狗概念版」App 里新建一个，它会自动同步到这里。
            </p>
            <button
              v-for="p in candidates"
              :key="p.listid"
              class="pl-row"
              :class="{ picked: selected.includes(String(p.listid)), like: isLikePlaylist(p) }"
              type="button"
              :disabled="submitting"
              @click="toggle(p)"
            >
              <span class="ck" :class="{ on: selected.includes(String(p.listid)) }">
                <Check v-if="selected.includes(String(p.listid))" :size="12" :stroke-width="3" />
              </span>
              <div class="pl-thumb">
                <CoverImage :src="p.cover" :alt="p.name" rounded="sm" :icon-size="16" />
                <span v-if="isLikePlaylist(p)" class="like-dot"><Heart :size="10" fill="currentColor" /></span>
              </div>
              <div class="pl-info">
                <span class="pl-title truncate">
                  {{ p.name }}
                  <em v-if="isLikePlaylist(p)" class="like-tag">{{ user.isLiked(ui.addTrack) ? '已喜欢' : '红心喜欢' }}</em>
                </span>
                <span class="pl-meta">{{ p.songCount ? `${p.songCount} 首歌曲` : '歌单' }}</span>
              </div>
              <span v-if="isLikePlaylist(p) && user.isLiked(ui.addTrack)" class="liked-mark">
                <Heart :size="13" fill="currentColor" />
              </span>
            </button>
          </div>

          <footer class="modal-foot">
            <span class="foot-tip">可同时勾选多个歌单 · 支持自己创建的歌单与「我喜欢」</span>
            <div class="foot-actions">
              <button class="btn-ghost" type="button" :disabled="submitting" @click="close">取消</button>
              <button class="btn-primary" type="button" :disabled="submitting || !total" @click="submit">
                <Loader2 v-if="submitting" :size="14" class="spin" />
                <span v-if="submitting">正在添加 {{ doneCount }}/{{ total }}…</span>
                <span v-else-if="total">添加到 {{ total }} 个歌单</span>
                <span v-else>请选择歌单</span>
              </button>
            </div>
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
  width: min(460px, 100%);
  max-height: min(82vh, 680px);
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
  max-width: 320px;
}
.sel-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 14px 9px 16px;
  border-bottom: 1px solid var(--border-soft);
  background: var(--surface-2);
}
.sel-all {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  color: var(--text-2);
  padding: 3px 4px;
  border-radius: var(--radius-sm);
}
.sel-all:hover {
  color: var(--text);
}
.sel-count {
  font-size: 12px;
  color: var(--text-3);
}
.sel-count b {
  color: var(--accent-text);
  font-weight: 650;
}
.new-btn {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 9px;
  border-radius: var(--radius-sm);
  font-size: 12px;
  font-weight: 550;
  color: var(--accent-text);
  background: var(--accent-softer);
  transition: background-color 0.12s var(--ease);
}
.new-btn:hover:not(:disabled) {
  background: var(--accent-soft);
}
.new-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--border-soft);
  background: var(--surface-2);
  position: relative;
}
.new-input {
  flex: 1;
  min-width: 160px;
  height: 32px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong, var(--border));
  background: var(--surface);
  color: var(--text);
  font-size: 13px;
  outline: none;
}
.new-input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}
.new-submit {
  height: 32px;
  min-width: 54px;
  padding: 0 12px;
  border-radius: var(--radius-sm);
  background: var(--accent);
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.new-submit:disabled {
  opacity: 0.45;
}
.new-cancel {
  height: 32px;
  padding: 0 8px;
  font-size: 12.5px;
  color: var(--text-3);
}
.new-cancel:hover {
  color: var(--text);
}
.new-err {
  flex-basis: 100%;
  margin: 0;
  font-size: 12px;
  color: var(--danger);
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
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  text-align: left;
  transition: background-color 0.12s var(--ease);
}
.pl-row:hover:not(:disabled) {
  background: var(--surface-hover);
}
.pl-row.picked {
  background: var(--accent-softer);
}
.pl-row.picked:hover:not(:disabled) {
  background: var(--accent-soft);
}
.ck {
  width: 18px;
  height: 18px;
  border-radius: 5px;
  border: 1.5px solid var(--border-strong, var(--border));
  background: var(--surface);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  transition: background-color 0.12s var(--ease), border-color 0.12s var(--ease);
}
.ck.on {
  background: var(--accent);
  border-color: var(--accent);
}
.pl-thumb {
  position: relative;
  width: 42px;
  height: 42px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  flex: none;
}
.like-dot {
  position: absolute;
  right: 2px;
  bottom: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #ff4d6a;
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.28);
}
.pl-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.pl-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13.5px;
  font-weight: 500;
  min-width: 0;
}
.like-tag {
  font-style: normal;
  font-size: 10.5px;
  font-weight: 550;
  color: #e83658;
  background: rgba(255, 77, 106, 0.12);
  padding: 1px 5px;
  border-radius: 4px;
  flex: none;
}
.pl-meta {
  font-size: 12px;
  color: var(--text-3);
}
.liked-mark {
  color: #ff4d6a;
  flex: none;
  margin-right: 2px;
}
.modal-foot {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 11px 16px 13px;
  border-top: 1px solid var(--border-soft);
  background: var(--surface-2);
}
.foot-tip {
  font-size: 11.5px;
  color: var(--text-3);
}
.foot-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
.btn-ghost {
  height: 32px;
  padding: 0 14px;
  border-radius: var(--radius-sm);
  font-size: 13px;
  color: var(--text-2);
}
.btn-ghost:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text);
}
.btn-primary {
  height: 34px;
  min-width: 140px;
  padding: 0 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border-radius: var(--radius-sm);
  background: var(--accent);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  box-shadow: var(--shadow-sm);
  transition: background-color 0.12s var(--ease), opacity 0.12s var(--ease);
}
.btn-primary:hover:not(:disabled) {
  background: var(--accent-hover);
}
.btn-primary:disabled {
  opacity: 0.45;
  box-shadow: none;
}
@media (max-width: 560px) {
  .modal-foot {
    padding: 10px 12px 12px;
  }
  .btn-primary {
    min-width: 0;
    flex: 1;
  }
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