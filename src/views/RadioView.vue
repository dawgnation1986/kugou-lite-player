<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Heart, Loader2, Play, RadioTower, RefreshCw, Sparkles, TriangleAlert } from 'lucide-vue-next'
import { api, type RadioScene, type Track } from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import TrackList from '@/components/TrackList.vue'
import { usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'
import { useUserStore } from '@/stores/user'

const route = useRoute()
const router = useRouter()
const player = usePlayerStore()
const ui = useUiStore()
const user = useUserStore()

const scenes = ref<RadioScene[]>([])
const scenesLoading = ref(true)
const scenesError = ref('')
const currentId = ref('red_heart_radio')
const tracks = ref<Track[]>([])
const loading = ref(false)
const error = ref('')
const loadedAt = ref(0)
let loadSeq = 0

function isRadioScene(s: RadioScene | null): boolean {
  return Boolean(s && (s.key === 'red_heart_radio' || s.key === 'niche_radio' || s.tagid === '-1' || s.tagid === '-2'))
}

const currentScene = computed<RadioScene | null>(() => scenes.value.find((s) => s.key === currentId.value) || scenes.value[0] || null)
const isRadio = computed(() => isRadioScene(currentScene.value))
const mode = computed<'normal' | 'small'>(() => (currentScene.value && (currentScene.value.key === 'niche_radio' || currentScene.value.tagid === '-2') ? 'small' : 'normal'))

const description = computed(() => {
  const s = currentScene.value
  if (!s) return ''
  if (s.key === 'red_heart_radio' || s.tagid === '-1') return '从你的红心和常听里挑歌。登录后会按你的口味走，未登录先听概念版通用推荐。'
  if (s.key === 'niche_radio' || s.tagid === '-2') return '绕开热歌榜，挖一些偏门但耐听的歌，适合想换换耳朵的时候。'
  return `「${s.name}」场景电台，概念版免费听。点开就能播，适合当下这个状态。`
})

const currentIcon = computed(() => currentScene.value?.homeIcon || currentScene.value?.icon || '')

async function loadScenes() {
  scenesLoading.value = true
  scenesError.value = ''
  try {
    const r = await api.radioScenes()
    scenes.value = r.scenes || []
    const want = String(route.query.tagid || '')
    const hit = scenes.value.find((s) => s.key === want || s.tagid === want || s.id === want)
    if (hit) currentId.value = hit.key
    else if (!scenes.value.some((s) => s.key === currentId.value) && scenes.value.length) currentId.value = scenes.value[0].key
  } catch (e: any) {
    scenesError.value = e?.message || '获取场景电台失败'
  } finally {
    scenesLoading.value = false
  }
}

async function loadSongs(silent = false) {
  const s = currentScene.value
  if (!s) return
  const seq = ++loadSeq
  if (!silent) tracks.value = []
  loading.value = true
  error.value = ''
  try {
    const r = isRadioScene(s)
      ? await api.radioSongs(mode.value)
      : await api.radioSceneSongs(s.tagid, 12)
    if (seq !== loadSeq) return
    tracks.value = r.tracks || []
    loadedAt.value = Date.now()
    if (!tracks.value.length) error.value = '这个电台暂时没有返回歌曲，换一个场景试试'
  } catch (e: any) {
    if (seq !== loadSeq) return
    error.value = e?.message || '电台歌曲加载失败'
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function pickScene(s: RadioScene) {
  if (currentId.value === s.key) return
  currentId.value = s.key
  router.replace({ query: { tagid: s.key } })
}

function playAll() {
  if (!tracks.value.length) {
    ui.toast('电台歌曲还没加载好', 'info')
    return
  }
  player.playList(tracks.value, 0)
}

function shufflePlay() {
  if (!tracks.value.length) return
  const idx = Math.floor(Math.random() * tracks.value.length)
  player.playList(tracks.value, idx)
}

watch(currentId, () => loadSongs())

onMounted(async () => {
  await loadScenes()
  if (scenes.value.length) await loadSongs()
})
</script>

<template>
  <div class="page radio-page">
    <header class="radio-head">
      <div class="rh-text">
        <span class="rh-kicker"><RadioTower :size="14" /> 概念版 · 免费听</span>
        <h1>场景电台</h1>
        <p>红心 Radio、小众 Radio，还有专注 / 运动 / 睡前这些场景。点一个场景，直接开播。</p>
      </div>
      <div v-if="loadedAt" class="rh-refresh">
        <span class="rh-time tabular">{{ new Date(loadedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) }} 更新</span>
        <button class="btn btn-subtle btn-sm" type="button" :disabled="loading" @click="loadSongs(true)">
          <Loader2 v-if="loading" :size="13" class="spin" />
          <RefreshCw v-else :size="13" />
          换一批
        </button>
      </div>
    </header>

    <div v-if="scenesError && !scenes.length" class="state-box">
      <span class="state-icon"><TriangleAlert :size="24" /></span>
      <h3>场景电台没加载出来</h3>
      <p class="selectable">{{ scenesError }}</p>
      <button class="btn btn-primary" type="button" @click="loadScenes().then(() => loadSongs())">
        <RefreshCw :size="15" />
        重试
      </button>
    </div>

    <template v-else>
      <section class="scene-strip" aria-label="电台场景">
        <template v-if="scenesLoading && !scenes.length">
          <div v-for="n in 6" :key="n" class="scene-pill is-skeleton">
            <span class="skeleton sp-icon" />
            <span class="skeleton sp-line" />
          </div>
        </template>
        <template v-else>
          <button
            v-for="s in scenes"
            :key="s.key"
            class="scene-pill"
            :class="{ active: currentScene?.key === s.key }"
            type="button"
            :title="s.name"
            @click="pickScene(s)"
          >
            <img v-if="s.icon" class="sp-icon-img" :src="s.icon" alt="" loading="lazy" draggable="false" />
            <span v-else class="sp-icon-fallback"><RadioTower :size="16" /></span>
            <span class="sp-name truncate">{{ s.name }}</span>
            <Heart v-if="s.key === 'red_heart_radio' || s.tagid === '-1'" :size="12" class="sp-hot" fill="currentColor" />
          </button>
        </template>
      </section>

      <section v-if="currentScene" class="radio-hero">
        <div class="rh-cover">
          <img v-if="currentIcon" :src="currentIcon" alt="" draggable="false" />
          <RadioTower v-else :size="46" />
        </div>
        <div class="rh-body">
          <div class="rh-title-row">
            <h2>{{ currentScene.name }}</h2>
            <span class="rh-badge"><Sparkles :size="11" /> 免费听</span>
          </div>
          <p class="rh-desc">{{ description }}</p>
          <div class="rh-actions">
            <button class="btn btn-primary btn-lg" type="button" :disabled="loading || !tracks.length" @click="playAll">
              <Play :size="16" fill="currentColor" :stroke-width="0" />
              播放全部
            </button>
            <button class="btn btn-ghost btn-lg" type="button" :disabled="loading || !tracks.length" @click="shufflePlay">
              随机一首
            </button>
            <button class="btn btn-ghost btn-lg" type="button" :disabled="loading" @click="loadSongs(true)">
              <Loader2 v-if="loading" :size="15" class="spin" />
              <RefreshCw v-else :size="15" />
              换一批
            </button>
          </div>
          <p v-if="isRadio && !user.loggedIn" class="rh-hint">未登录时是通用推荐，登录酷狗后会慢慢变成你的私人口味。</p>
        </div>
      </section>

      <section class="radio-list-sec">
        <div class="rls-head">
          <div>
            <h3>本场景歌曲</h3>
            <p v-if="!loading && tracks.length">共 {{ tracks.length }} 首 · 来自「{{ currentScene?.name }}」</p>
            <p v-else-if="loading">正在从概念版电台取歌…</p>
          </div>
        </div>

        <div v-if="error && !loading && !tracks.length" class="state-box small">
          <span class="state-icon"><TriangleAlert :size="20" /></span>
          <p class="selectable">{{ error }}</p>
          <button class="btn btn-primary btn-sm" type="button" @click="loadSongs()">
            <RefreshCw :size="14" />
            重试
          </button>
        </div>
        <TrackList v-else :tracks="tracks" :loading="loading" :skeleton-count="8" :show-album="true">
          <template #empty>
            <div class="empty-hint">这个电台暂时没歌，换一批试试。</div>
          </template>
        </TrackList>
      </section>
    </template>
  </div>
</template>

<style scoped>
.radio-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.radio-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
}
.rh-text {
  min-width: 0;
}
.rh-kicker {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 9px;
  border-radius: 99px;
  font-size: 12px;
  font-weight: 550;
  color: var(--accent-text);
  background: var(--accent-soft);
}
.rh-text h1 {
  margin: 10px 0 0;
  font-size: 24px;
  font-weight: 680;
  letter-spacing: -0.015em;
  line-height: 1.25;
}
.rh-text p {
  margin: 6px 0 0;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--text-2);
  max-width: 620px;
}
.rh-refresh {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
  padding-bottom: 2px;
}
.rh-time {
  font-size: 12px;
  color: var(--text-3);
}
.scene-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.scene-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 38px;
  padding: 0 12px 0 8px;
  border-radius: 99px;
  border: 1px solid var(--border);
  background: var(--surface);
  font-size: 13px;
  font-weight: 500;
  color: var(--text-2);
  transition: background-color 0.13s var(--ease), border-color 0.13s var(--ease), color 0.13s var(--ease), box-shadow 0.13s var(--ease);
}
.scene-pill:hover {
  border-color: var(--border-strong, var(--border));
  background: var(--surface-hover);
  color: var(--text);
}
.scene-pill.active {
  color: var(--accent-text);
  background: var(--accent-soft);
  border-color: var(--accent);
  font-weight: 600;
  box-shadow: 0 2px 10px -4px var(--accent);
}
.sp-icon-img,
.sp-icon-fallback {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  flex: none;
  object-fit: cover;
  background: var(--surface-3);
}
.sp-icon-fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-2);
}
.sp-name {
  max-width: 92px;
}
.sp-hot {
  color: #ff4d6a;
  flex: none;
}
.scene-pill.is-skeleton {
  pointer-events: none;
}
.scene-pill.is-skeleton .sp-icon {
  width: 24px;
  height: 24px;
  border-radius: 50%;
}
.scene-pill.is-skeleton .sp-line {
  width: 58px;
  height: 11px;
  border-radius: 3px;
}
.radio-hero {
  display: flex;
  align-items: center;
  gap: 22px;
  padding: 22px 24px;
  background: var(--hero-bg);
  border: 1px solid var(--hero-border);
  border-radius: var(--radius-xl);
}
.rh-cover {
  width: 120px;
  height: 120px;
  flex: none;
  border-radius: var(--radius-lg);
  overflow: hidden;
  background: var(--surface);
  box-shadow: var(--cover-shadow);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--accent-text);
}
.rh-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.rh-body {
  min-width: 0;
  flex: 1;
}
.rh-title-row {
  display: flex;
  align-items: center;
  gap: 9px;
}
.rh-title-row h2 {
  margin: 0;
  font-size: 22px;
  font-weight: 680;
  color: var(--hero-text);
  letter-spacing: -0.01em;
}
.rh-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 21px;
  padding: 0 7px;
  border-radius: 99px;
  font-size: 11px;
  font-weight: 600;
  color: var(--hero-text);
  background: rgba(255, 255, 255, 0.42);
}
:root[data-theme='dark'] .rh-badge {
  background: rgba(255, 255, 255, 0.08);
}
.rh-desc {
  margin: 7px 0 0;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--hero-text-2);
  max-width: 620px;
}
.rh-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
}
.rh-actions .btn-ghost {
  border-color: var(--hero-border);
  color: var(--hero-text);
}
.rh-actions .btn-ghost:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.35);
}
:root[data-theme='dark'] .rh-actions .btn-ghost:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.07);
}
.rh-hint {
  margin: 10px 0 0;
  font-size: 12px;
  color: var(--hero-text-2);
  opacity: 0.88;
}
.radio-list-sec {
  min-width: 0;
}
.rls-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}
.rls-head h3 {
  margin: 0;
  font-size: 15.5px;
  font-weight: 650;
}
.rls-head p {
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--text-3);
}
.empty-hint {
  padding: 34px 12px;
  text-align: center;
  font-size: 13px;
  color: var(--text-3);
}
@media (max-width: 820px) {
  .radio-hero {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
    padding: 18px;
  }
  .rh-cover {
    width: 92px;
    height: 92px;
  }
  .radio-head {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>