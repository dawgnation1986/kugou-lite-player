<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Loader2, Play, Radio, RefreshCw, Sparkles, TriangleAlert } from 'lucide-vue-next'
import { api, type Track } from '@/api'
import TrackList from '@/components/TrackList.vue'
import { usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'

const player = usePlayerStore()
const ui = useUiStore()

const tracks = ref<Track[]>([])
const loading = ref(false)
const refreshing = ref(false)
const error = ref('')
const loaded = ref(false)
const started = ref(false)

async function load(mode: 'init' | 'refresh' = 'init') {
  if (mode === 'init') loading.value = true
  else refreshing.value = true
  error.value = ''
  try {
    const r = await api.fm()
    const next = (r.tracks || []).filter((t) => t && t.hash)
    if (!next.length) throw new Error('私人漫游暂时没有返回歌曲，稍后再试试')
    tracks.value = next
    loaded.value = true
    if (mode === 'refresh') {
      ui.toast('已换一批漫游歌曲', 'success', 1600)
      if (started.value) {
        player.playList(next, 0)
      }
    }
  } catch (e: any) {
    const msg = e?.message || '获取私人漫游失败'
    if (mode === 'init') error.value = msg
    else ui.toast(msg, 'error')
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

function startRoam() {
  if (!tracks.value.length) return
  started.value = true
  player.playList(tracks.value, 0)
}

function refresh() {
  if (refreshing.value) return
  load('refresh')
}

onMounted(() => load('init'))
</script>

<template>
  <div class="page fm-view">
    <section class="fm-hero">
      <div class="fm-hero-deco" aria-hidden="true">
        <span class="fm-ring r1" />
        <span class="fm-ring r2" />
        <span class="fm-ring r3" />
      </div>
      <div class="fm-hero-main">
        <span class="fm-kicker"><Radio :size="14" /> PERSONAL RADIO</span>
        <h1>私人漫游</h1>
        <p>像电台一样不用挑歌。每次给你 5 首不同口味的推荐，越听越懂你，听到喜欢的直接点进去完整播放。</p>
        <div class="fm-hero-actions">
          <button class="fm-btn fm-btn-light" type="button" :disabled="loading || !tracks.length" @click="startRoam">
            <Play :size="16" fill="currentColor" :stroke-width="0" />
            开始漫游
          </button>
          <button class="fm-btn fm-btn-ghost" type="button" :disabled="loading || refreshing" @click="refresh">
            <Loader2 v-if="refreshing" :size="15" class="spin" />
            <RefreshCw v-else :size="15" />
            换一批
          </button>
        </div>
      </div>
      <div class="fm-disc" aria-hidden="true">
        <div class="fm-disc-groove g1" />
        <div class="fm-disc-groove g2" />
        <div class="fm-disc-groove g3" />
        <div class="fm-disc-label">
          <Sparkles :size="28" />
          <span>为你推荐</span>
        </div>
      </div>
    </section>

    <section class="fm-list-sec">
      <div class="fm-sec-head">
        <div>
          <h2>为你漫游的歌曲</h2>
          <p v-if="tracks.length">本次推荐 {{ tracks.length }} 首，点击任意一首开始播放</p>
          <p v-else>正在准备你的专属电台…</p>
        </div>
        <span v-if="loaded" class="fm-live-dot"><i /> 实时推荐</span>
      </div>

      <div v-if="error" class="state-box">
        <span class="state-icon"><TriangleAlert :size="24" /></span>
        <h3>私人漫游没连上</h3>
        <p class="selectable">{{ error }}</p>
        <button class="btn btn-primary" type="button" @click="load('init')">
          <RefreshCw :size="15" />
          重试
        </button>
      </div>

      <TrackList v-else :tracks="tracks" :loading="loading" :skeleton-count="5" />

      <p class="fm-foot-note">漫游推荐来自酷狗概念版「personal/fm」接口；未登录时会按设备推荐，登录后更贴合你的口味。</p>
    </section>
  </div>
</template>

<style scoped>
.fm-view {
  max-width: 980px;
}
.fm-hero {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 20px;
  min-height: 236px;
  padding: 30px 34px;
  border-radius: 22px;
  color: #fff;
  background:
    radial-gradient(120% 150% at 88% 10%, rgba(125, 211, 252, 0.55) 0%, rgba(125, 211, 252, 0) 48%),
    linear-gradient(118deg, #1e56d6 0%, #2f6bff 48%, #54a9ff 100%);
  box-shadow: 0 18px 40px -22px rgba(30, 86, 214, 0.7);
  margin-bottom: 26px;
}
.fm-hero-main {
  position: relative;
  z-index: 2;
  flex: 1;
  min-width: 0;
}
.fm-kicker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 650;
  letter-spacing: 0.12em;
  color: rgba(255, 255, 255, 0.78);
  margin-bottom: 10px;
}
.fm-hero h1 {
  margin: 0 0 8px;
  font-size: 34px;
  line-height: 1.15;
  font-weight: 760;
  letter-spacing: -0.01em;
}
.fm-hero p {
  margin: 0;
  max-width: 500px;
  font-size: 13.5px;
  line-height: 1.65;
  color: rgba(255, 255, 255, 0.86);
}
.fm-hero-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 20px;
}
.fm-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 40px;
  padding: 0 20px;
  border-radius: 999px;
  font-size: 13.5px;
  font-weight: 650;
  transition: transform 0.13s var(--ease), background-color 0.13s var(--ease), opacity 0.13s;
}
.fm-btn:disabled {
  opacity: 0.55;
  cursor: default;
}
.fm-btn:not(:disabled):active {
  transform: scale(0.97);
}
.fm-btn-light {
  background: #fff;
  color: #1e56d6;
  box-shadow: 0 8px 20px -8px rgba(10, 30, 90, 0.55);
}
.fm-btn-light:hover:not(:disabled) {
  background: #f3f8ff;
}
.fm-btn-ghost {
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  border: 1px solid rgba(255, 255, 255, 0.26);
  backdrop-filter: blur(6px);
}
.fm-btn-ghost:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.22);
}
.fm-hero-deco {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.fm-ring {
  position: absolute;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.16);
}
.fm-ring.r1 {
  width: 420px;
  height: 420px;
  right: -110px;
  top: -100px;
}
.fm-ring.r2 {
  width: 300px;
  height: 300px;
  right: -50px;
  top: -40px;
  border-color: rgba(255, 255, 255, 0.22);
}
.fm-ring.r3 {
  width: 190px;
  height: 190px;
  right: 5px;
  top: 22px;
  border-color: rgba(255, 255, 255, 0.28);
}
.fm-disc {
  position: relative;
  z-index: 1;
  flex: none;
  width: 176px;
  height: 176px;
  border-radius: 50%;
  background:
    radial-gradient(circle at 50% 50%, #16244d 0 17%, #233f8f 17.5% 21%, #0d1630 21.5% 28%, #182b5e 28.5% 34%, #0d1630 34.5% 44%, #1a2d62 44.5% 50%, #0d1630 50.5% 62%, #1b316d 62.5% 69%, #0b1226 69.5% 100%);
  box-shadow: 0 22px 36px -18px rgba(4, 16, 56, 0.75), inset 0 0 0 2px rgba(255, 255, 255, 0.1);
  display: flex;
  align-items: center;
  justify-content: center;
  animation: fm-spin 18s linear infinite;
}
.fm-disc-groove {
  position: absolute;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.fm-disc-groove.g1 {
  inset: 12px;
}
.fm-disc-groove.g2 {
  inset: 26px;
}
.fm-disc-groove.g3 {
  inset: 42px;
}
.fm-disc-label {
  position: relative;
  width: 78px;
  height: 78px;
  border-radius: 50%;
  background: linear-gradient(145deg, #f8fbff, #cfe5ff);
  color: #1e56d6;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  box-shadow: inset 0 0 0 4px rgba(30, 86, 214, 0.1);
}
.fm-disc-label span {
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
}
@keyframes fm-spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
.fm-list-sec {
  padding: 0 2px;
}
.fm-sec-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.fm-sec-head h2 {
  margin: 0 0 3px;
  font-size: 18px;
  font-weight: 680;
  color: var(--text);
}
.fm-sec-head p {
  margin: 0;
  font-size: 12.5px;
  color: var(--text-2);
}
.fm-live-dot {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--accent-text);
}
.fm-live-dot i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-softer);
}
.fm-foot-note {
  margin: 16px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}
@media (max-width: 760px) {
  .fm-disc {
    display: none;
  }
  .fm-hero {
    padding: 24px;
  }
  .fm-hero h1 {
    font-size: 28px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .fm-disc {
    animation: none;
  }
}
</style>