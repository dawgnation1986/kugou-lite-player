<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  CheckCircle2,
  Clock3,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Loader2,
  Music2,
  Play,
  RefreshCw,
  Search,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-vue-next'
import { api, type LocalDbInfo, type LocalTrack, type Track } from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import EqualizerBars from '@/components/EqualizerBars.vue'
import { formatDuration } from '@/utils/format'
import { usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'

const player = usePlayerStore()
const ui = useUiStore()

const tracks = ref<LocalTrack[]>([])
const dbInfo = ref<LocalDbInfo | null>(null)
const loading = ref(false)
const scanning = ref(false)
const scanFolder = ref('')
const lastResult = ref<{ added: number; updated: number; scanned: number; total: number; skipped: number; truncated?: boolean; folder?: string } | null>(null)
const error = ref('')
const removingId = ref<number | null>(null)

function desktopBridge(): any {
  return (window as any).kgDesktop || null
}
const isDesktop = computed(() => Boolean(desktopBridge()?.isDesktop))

function toTrack(t: LocalTrack): Track {
  return {
    id: `local:${t.id}`,
    hash: `local:${t.id}`,
    name: t.name || '未知歌曲',
    artist: t.artist || '未知歌手',
    album: t.album || '',
    cover: '',
    duration: Number(t.duration) || 0,
    vip: false,
    privilege: null,
    mixId: '',
    source: 'local',
    localId: t.id,
    filePath: t.path,
  }
}
const playableTracks = computed<Track[]>(() => tracks.value.map(toTrack))

async function loadTracks() {
  loading.value = true
  error.value = ''
  try {
    const r = await api.localTracks()
    tracks.value = r.tracks || []
    dbInfo.value = r.db || null
  } catch (e: any) {
    error.value = e?.message || '读取本地曲库失败'
  } finally {
    loading.value = false
  }
}

async function pickAndScan() {
  const bridge = desktopBridge()
  if (!bridge || typeof bridge.pickFolder !== 'function') {
    if (!scanFolder.value.trim()) {
      ui.toast('请输入要扫描的音乐文件夹绝对路径', 'info')
      return
    }
    await runScan(scanFolder.value.trim())
    return
  }
  try {
    const picked = await bridge.pickFolder()
    if (!picked || !picked.ok || !picked.folder) {
      if (picked && picked.message) ui.toast(picked.message, 'error')
      return
    }
    scanFolder.value = picked.folder
    await runScan(picked.folder)
  } catch (e: any) {
    ui.toast(e?.message || '打开文件夹选择框失败', 'error')
  }
}

async function runScan(folder: string) {
  const target = String(folder || '').trim()
  if (!target) {
    ui.toast('请先选择或输入要扫描的文件夹', 'info')
    return
  }
  if (scanning.value) return
  scanning.value = true
  error.value = ''
  try {
    const r = await api.scanLocalFolder(target)
    if (!r.ok) {
      error.value = r.message || r.error || '扫描失败'
      ui.toast(error.value, 'error')
      return
    }
    lastResult.value = {
      added: Number(r.added) || 0,
      updated: Number(r.updated) || 0,
      scanned: Number(r.scanned) || 0,
      total: Number(r.total) || 0,
      skipped: Number(r.skipped) || 0,
      truncated: Boolean(r.truncated),
      folder: r.folder || target,
    }
    ui.toast(`扫描完成：新增 ${lastResult.value.added} 首，曲库共 ${lastResult.value.total} 首`, 'success', 2600)
    await loadTracks()
  } catch (e: any) {
    error.value = e?.message || '扫描本地文件夹失败'
    ui.toast(error.value, 'error')
  } finally {
    scanning.value = false
  }
}

function playAt(index: number) {
  if (!playableTracks.value.length) return
  player.playList(playableTracks.value, index)
}

function playAll() {
  if (!playableTracks.value.length) {
    ui.toast('本地曲库还是空的，先添加一个音乐文件夹', 'info')
    return
  }
  player.playList(playableTracks.value, 0)
}

async function removeTrack(t: LocalTrack) {
  if (removingId.value !== null) return
  removingId.value = t.id
  try {
    const r = await api.deleteLocalTrack(t.id)
    if (r.ok) {
      tracks.value = tracks.value.filter((x) => x.id !== t.id)
      ui.toast('已从本地曲库移除（硬盘上的文件不会删除）', 'info', 2200)
    } else {
      ui.toast(r.message || '移除失败', 'error')
    }
  } catch (e: any) {
    ui.toast(e?.message || '移除失败', 'error')
  } finally {
    removingId.value = null
  }
}

function isCurrent(t: LocalTrack): boolean {
  return player.currentTrack?.hash === `local:${t.id}`
}
function isPlaying(t: LocalTrack): boolean {
  return player.playing && isCurrent(t)
}

onMounted(() => {
  loadTracks()
})
</script>

<template>
  <div class="page local-view">
    <header class="page-head">
      <div>
        <h1 class="page-title">本地音乐</h1>
        <p class="page-sub">扫描电脑里的音乐文件夹，离线也能播放；曲库索引保存在本机 SQLite 数据库里，不会上传</p>
      </div>
      <div class="head-actions">
        <button class="btn btn-ghost btn-sm" type="button" :disabled="loading" @click="loadTracks">
          <RefreshCw :size="14" :class="{ spin: loading }" />
          刷新
        </button>
        <button class="btn btn-ghost btn-sm" type="button" :disabled="!tracks.length" @click="playAll">
          <Play :size="13" fill="currentColor" :stroke-width="0" />
          播放全部
        </button>
      </div>
    </header>

    <section class="local-scan-card">
      <div class="scan-main">
        <div class="scan-title-row">
          <span class="scan-icon"><FolderPlus :size="17" /></span>
          <div>
            <div class="scan-title">添加本地音乐文件夹</div>
            <div class="scan-desc">支持 MP3 / FLAC / WAV / M4A / AAC / OGG / OPUS，自动读取歌手、歌名、专辑与时长</div>
          </div>
        </div>
        <div v-if="!isDesktop" class="scan-path-row">
          <input
            v-model="scanFolder"
            class="input scan-input"
            type="text"
            placeholder="浏览器访问时请输入服务器上的绝对路径，例如 /home/user/Music 或 D:\Music"
            @keydown.enter.prevent="runScan(scanFolder)"
          />
          <button class="btn btn-ghost btn-sm" type="button" :disabled="scanning" @click="runScan(scanFolder)">
            <Search :size="14" />
            扫描
          </button>
        </div>
        <div v-else class="scan-path-row">
          <div class="scan-picked truncate" :title="scanFolder">
            <FolderOpen :size="14" />
            <span>{{ scanFolder || '还没有选择文件夹' }}</span>
          </div>
          <button v-if="scanFolder" class="btn btn-ghost btn-sm" type="button" :disabled="scanning" @click="runScan(scanFolder)">
            <RefreshCw :size="14" :class="{ spin: scanning }" />
            重新扫描
          </button>
        </div>
      </div>
      <button class="btn btn-primary scan-btn" type="button" :disabled="scanning" @click="pickAndScan">
        <Loader2 v-if="scanning" :size="15" class="spin" />
        <FolderPlus v-else :size="15" />
        {{ scanning ? '正在扫描…' : '选择文件夹并扫描' }}
      </button>
    </section>

    <div v-if="lastResult" class="scan-result">
      <CheckCircle2 :size="15" />
      <span>
        上次扫描：新增 <b class="tabular">{{ lastResult.added }}</b> 首，更新 <b class="tabular">{{ lastResult.updated }}</b> 首，曲库共
        <b class="tabular">{{ lastResult.total }}</b> 首
        <template v-if="lastResult.skipped">（跳过 {{ lastResult.skipped }} 个非音频文件）</template>
      </span>
      <span v-if="lastResult.truncated" class="scan-warn">文件夹太大，只扫描了前 6000 首</span>
      <button class="scan-result-close" type="button" title="关闭提示" @click="lastResult = null"><X :size="14" /></button>
    </div>

    <div v-if="error" class="error-banner">
      <TriangleAlert :size="16" />
      <span class="selectable">{{ error }}</span>
    </div>

    <div class="local-summary">
      <span class="summary-chip"><Music2 :size="13" /> 曲库 <b class="tabular">{{ tracks.length }}</b> 首</span>
      <span v-if="dbInfo" class="summary-chip"><HardDrive :size="13" /> 数据库 <b class="tabular">{{ (dbInfo.size / 1024).toFixed(0) }} KB</b></span>
      <span class="summary-hint">扫描只会读取音频文件的标签信息，移出曲库不会删除硬盘上的原文件</span>
    </div>

    <div v-if="loading && !tracks.length" class="local-list">
      <div v-for="n in 6" :key="n" class="ll-row skeleton-row">
        <div class="skeleton sk-idx" />
        <div class="skeleton sk-cover" />
        <div class="ll-text">
          <div class="skeleton sk-line" :style="{ width: `${42 + n * 5}%` }" />
          <div class="skeleton sk-line sm" :style="{ width: `${22 + n * 3}%` }" />
        </div>
      </div>
    </div>

    <template v-else-if="tracks.length">
      <div class="ll-head">
        <span class="c-idx">#</span>
        <span>标题</span>
        <span class="c-album">专辑 / 格式</span>
        <span class="c-dur">时长</span>
        <span class="c-act"></span>
      </div>
      <div class="local-list">
        <div
          v-for="(t, i) in tracks"
          :key="t.id"
          class="ll-row"
          :class="{ current: isCurrent(t), playing: isPlaying(t) }"
          role="button"
          tabindex="0"
          :title="`播放 ${t.name} - ${t.artist}\n${t.path}`"
          @click="playAt(i)"
          @keydown.enter.prevent="playAt(i)"
        >
          <div class="c-idx">
            <EqualizerBars v-if="isCurrent(t)" :playing="isPlaying(t)" />
            <span v-else class="tabular">{{ i + 1 }}</span>
          </div>
          <div class="ll-text">
            <div class="ll-name truncate">{{ t.name }}<span class="local-badge">本地</span></div>
            <div class="ll-artist truncate">{{ t.artist || '未知歌手' }}</div>
          </div>
          <div class="c-album truncate" :title="t.album || t.path">
            <span class="fmt-chip">{{ (t.ext || '').replace('.', '').toUpperCase() }}</span>
            {{ t.album || '—' }}
          </div>
          <div class="c-dur tabular"><Clock3 :size="12" /> {{ formatDuration(t.duration) }}</div>
          <div class="c-act">
            <button
              class="icon-btn remove-btn"
              type="button"
              title="从本地曲库移除（不删除硬盘文件）"
              :disabled="removingId === t.id"
              @click.stop="removeTrack(t)"
            >
              <Trash2 :size="15" />
            </button>
          </div>
        </div>
      </div>
    </template>

    <div v-else-if="!loading" class="state-box">
      <span class="state-icon"><FolderOpen :size="24" /></span>
      <h3>本地曲库还是空的</h3>
      <p>点击右上方的「选择文件夹并扫描」，把电脑里的音乐文件夹加进来，就能在这里离线播放并计入听歌统计。</p>
      <button class="btn btn-primary" type="button" :disabled="scanning" @click="pickAndScan">
        <FolderPlus :size="15" />
        选择音乐文件夹
      </button>
    </div>
  </div>
</template>

<style scoped>
.local-view {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.local-scan-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 18px 20px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
}
.scan-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.scan-title-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.scan-icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: var(--accent-soft);
  color: var(--accent-text);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.scan-title {
  font-size: 14.5px;
  font-weight: 650;
  color: var(--text);
}
.scan-desc {
  margin-top: 2px;
  font-size: 12.5px;
  color: var(--text-2);
}
.scan-path-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.scan-input {
  flex: 1;
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg);
  color: var(--text);
  font-size: 13px;
  outline: none;
}
.scan-input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}
.scan-picked {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 10px;
  background: var(--bg);
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-sm);
  font-size: 12.5px;
  color: var(--text-2);
}
.scan-picked svg {
  flex: none;
  color: var(--text-3);
}
.scan-btn {
  flex: none;
  height: 38px;
  padding: 0 18px;
}
.scan-result {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: var(--success-soft, #e8f7ee);
  color: var(--success, #167c43);
  border-radius: var(--radius-md);
  font-size: 12.5px;
}
:root[data-theme='dark'] .scan-result {
  background: rgba(34, 150, 88, 0.16);
}
.scan-warn {
  padding-left: 8px;
  border-left: 1px solid currentColor;
  opacity: 0.85;
}
.scan-result-close {
  margin-left: auto;
  width: 22px;
  height: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  color: inherit;
  opacity: 0.7;
}
.scan-result-close:hover {
  opacity: 1;
  background: rgba(0, 0, 0, 0.06);
}
.local-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.summary-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 9px;
  background: var(--surface);
  border: 1px solid var(--border-soft);
  border-radius: 999px;
  font-size: 12px;
  color: var(--text-2);
}
.summary-chip svg {
  color: var(--text-3);
}
.summary-hint {
  font-size: 12px;
  color: var(--text-3);
  margin-left: 4px;
}
.ll-head,
.ll-row {
  display: grid;
  grid-template-columns: 36px minmax(0, 2.2fr) minmax(0, 1.2fr) 92px 40px;
  align-items: center;
  gap: 10px;
  padding: 0 12px;
}
.ll-head {
  height: 30px;
  margin-top: 4px;
  font-size: 11.5px;
  color: var(--text-3);
  border-bottom: 1px solid var(--border-soft);
}
.c-idx {
  text-align: center;
  font-size: 12px;
  color: var(--text-3);
}
.c-dur {
  font-size: 12.5px;
  color: var(--text-3);
  display: flex;
  align-items: center;
  gap: 4px;
}
.c-act {
  display: flex;
  justify-content: flex-end;
}
.local-list {
  display: flex;
  flex-direction: column;
  margin-top: -8px;
}
.ll-row {
  min-height: 54px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background-color 0.12s var(--ease);
}
.ll-row:hover {
  background: var(--surface-hover);
}
.ll-row.current {
  background: var(--accent-soft);
}
.ll-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.ll-name {
  font-size: 13.5px;
  color: var(--text);
  font-weight: 500;
}
.ll-row.current .ll-name {
  color: var(--accent-text);
  font-weight: 650;
}
.local-badge {
  display: inline-flex;
  align-items: center;
  height: 15px;
  padding: 0 4px;
  margin-left: 6px;
  border-radius: 3px;
  font-size: 9.5px;
  font-weight: 600;
  color: var(--text-3);
  border: 1px solid var(--border);
  vertical-align: 1px;
}
.ll-artist {
  font-size: 12px;
  color: var(--text-3);
}
.c-album {
  font-size: 12.5px;
  color: var(--text-2);
  display: flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
}
.fmt-chip {
  flex: none;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.03em;
  padding: 1px 4px;
  border-radius: 3px;
  color: var(--text-3);
  background: var(--surface-3);
}
.remove-btn {
  width: 28px;
  height: 28px;
}
.remove-btn:hover {
  color: var(--danger);
  background: var(--danger-soft);
}
.sk-idx {
  width: 18px;
  height: 12px;
  margin: 0 auto;
}
.sk-cover {
  width: 34px;
  height: 34px;
  border-radius: 6px;
}
.skeleton-row {
  pointer-events: none;
}
@media (max-width: 860px) {
  .local-scan-card {
    flex-direction: column;
    align-items: stretch;
  }
  .scan-btn {
    align-self: flex-start;
  }
  .ll-head,
  .ll-row {
    grid-template-columns: 30px minmax(0, 1fr) 74px 34px;
  }
  .c-album {
    display: none;
  }
}
</style>