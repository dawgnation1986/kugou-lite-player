<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  ArrowLeft,
  Disc3,
  Gauge,
  Heart,
  ListEnd,
  ListMusic,
  ListOrdered,
  ListPlus,
  Loader2,
  Maximize2,
  MessageCircle,
  MessageSquareOff,
  Minimize2,
  MoreHorizontal,
  Pause,
  Play,
  RefreshCw,
  ThumbsUp,
  Timer,
  Repeat,
  Repeat1,
  Shuffle,
  Sparkles,
  SkipBack,
  SkipForward,
  Trash2,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-vue-next'
import { api, type CommentItem, type Track } from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import LxIcon from '@/components/LxIcon.vue'
import QueueList from '@/components/QueueList.vue'
import SuperImmersive from '@/components/SuperImmersive.vue'
import { findActiveLine, parseLyrics, type LyricLine, type LyricWord } from '@/utils/lrc'
import { formatCount, formatDuration } from '@/utils/format'
import { playModeLabel, usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'
import { useUserStore } from '@/stores/user'

const QUALITY_FALLBACK: Record<string, string> = { '128': '标准音质', '320': '高品音质', flac: 'FLAC 无损', high: 'Hi-Res 无损' }

const player = usePlayerStore()
const ui = useUiStore()
const user = useUserStore()
const router = useRouter()

const rootEl = ref<HTMLElement | null>(null)
const queueOpen = ref(false)
const commentsOpen = ref(false)
const moreOpen = ref(false)
const isFullscreen = ref(false)
const superOpen = ref(false)

const commentTotal = ref(0)
const collectCount = ref(0)
let collectSeq = 0
const comments = ref<CommentItem[]>([])
const commentsPage = ref(1)
const commentsMaxPage = ref(1)
const commentsLoading = ref(false)
const commentsMore = ref(false)
const commentsError = ref('')
let commentToken = 0

const RATE_OPTIONS = [0.75, 1, 1.25, 1.5, 2]
const SLEEP_OPTIONS: Array<{ label: string; value: number | 'track' | null }> = [
  { label: '不开启', value: null },
  { label: '播完当前', value: 'track' },
  { label: '15 分钟', value: 15 },
  { label: '30 分钟', value: 30 },
  { label: '60 分钟', value: 60 },
]
const rateLabel = computed(() => `${player.playbackRate}x`)
const sleepMins = computed(() => {
  if (player.sleepOnTrackEnd) return 0
  if (player.sleepEndAt) return Math.max(1, Math.ceil(player.sleepRemainingSec / 60))
  return 0
})
const sleepLabel = computed(() => {
  if (player.sleepOnTrackEnd) return '播完当前'
  if (player.sleepEndAt) {
    const sec = Math.max(0, player.sleepRemainingSec)
    const m = Math.floor(sec / 60)
    const s = sec % 60
    return `${m}:${String(s).padStart(2, '0')}`
  }
  return ''
})
const activeSleepValue = computed<number | 'track' | null>(() => {
  if (player.sleepOnTrackEnd) return 'track'
  if (!player.sleepEndAt) return null
  if (player.sleepRemainingSec > 45 * 60) return 60
  if (player.sleepRemainingSec > 20 * 60) return 30
  return 15
})
const commentsHasMore = computed(() => comments.value.length > 0 && commentsPage.value < commentsMaxPage.value)

const track = computed(() => player.currentTrack)
const lines = computed<LyricLine[]>(() => parseLyrics(lyricsRaw.value))
const activeIndex = computed(() => findActiveLine(lines.value, player.currentTime))

const lyricsRaw = ref('')
const lyricsState = ref<'idle' | 'loading' | 'ok' | 'none'>('idle')
const lyricsMessage = ref('')
const lyricsBox = ref<HTMLElement | null>(null)
const lineEls = ref<Array<HTMLElement | null>>([])
let loadToken = 0
let followPausedUntil = 0

const qualityText = computed(() => {
  if (track.value && player.qualityLabel) return player.qualityLabel
  return QUALITY_FALLBACK[ui.settings.quality] || '标准音质'
})

const modeLabel = computed(() => `播放模式：${playModeLabel(player.mode)}（点击切换）`)
const modeIcon = computed(() => {
  if (player.mode === 'repeat') return 'list-loop'
  if (player.mode === 'repeat-one') return 'single-loop'
  if (player.mode === 'shuffle') return 'list-random'
  return 'list-order'
})
const volumeIcon = computed(() => {
  if (player.muted || player.volume <= 0) return VolumeX
  if (player.volume < 0.5) return Volume1
  return Volume2
})

const bgStyle = computed(() => {
  const src = track.value?.cover
  if (!src) return {}
  return { backgroundImage: `url("${String(src).replace(/"/g, '%22')}")` }
})

const progressPct = computed(() => {
  if (!player.duration || player.duration <= 0) return 0
  return Math.min(100, Math.max(0, (player.currentTime / player.duration) * 100))
})
const progressValue = computed(() => Math.min(player.currentTime, player.duration || 0))
const volPct = computed(() => (player.muted ? 0 : Math.round(player.volume * 100)))

function onSeek(e: Event) {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) player.seek(v)
}
function onVolume(e: Event) {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) player.setVolume(v)
}

function locateLyrics() {
  if (activeIndex.value < 0) return
  scrollToIndex(activeIndex.value)
}

function goEqualizer() {
  router.push({ path: '/settings', query: { tab: 'playback' } })
}

function exitImmersive() {
  const state = window.history.state as { back?: string } | null
  if (state && state.back) router.back()
  else router.push('/')
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (rootEl.value) await rootEl.value.requestFullscreen()
  } catch (e: any) {
    ui.toast(e?.message || '当前环境不支持全屏', 'warning')
  }
}

function onFullscreenChange() {
  isFullscreen.value = Boolean(document.fullscreenElement)
}

function onWindowKeydown(e: KeyboardEvent) {
  if (superOpen.value) return
  if (e.key === 'Escape') {
    if (moreOpen.value) {
      moreOpen.value = false
      return
    }
    if (commentsOpen.value) {
      closeComments()
      return
    }
    if (queueOpen.value) {
      queueOpen.value = false
      return
    }
  }
  if (e.key !== 'Escape') return
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
  // 全屏状态下浏览器/Electron 会先退出全屏，再按一次 Esc 才退出沉浸播放页
  if (document.fullscreenElement) return
  exitImmersive()
}

async function loadLyrics(t: Track) {
  const token = ++loadToken
  if (t.source === 'local') {
    lyricsRaw.value = ''
    lyricsState.value = 'none'
    lyricsMessage.value = '本地歌曲暂时不加载在线歌词'
    lineEls.value = []
    return
  }
  lyricsState.value = 'loading'
  lyricsMessage.value = ''
  lyricsRaw.value = ''
  lineEls.value = []
  const r = await player.fetchLyrics(t)
  if (token !== loadToken) return
  if (r.ok && r.krc) {
    lyricsRaw.value = r.krc
    lyricsState.value = 'ok'
    await nextTick()
    if (lyricsBox.value) lyricsBox.value.scrollTop = 0
    if (activeIndex.value >= 0) scrollToIndex(activeIndex.value, false)
  } else {
    lyricsState.value = 'none'
    lyricsMessage.value = r.message || '这首歌暂时没有歌词'
  }
}

function retryLyrics() {
  if (track.value) loadLyrics(track.value)
}

function setLineEl(el: unknown, i: number) {
  lineEls.value[i] = (el as HTMLElement) || null
}

function scrollToIndex(idx: number, smooth = true) {
  if (Date.now() < followPausedUntil) return
  const box = lyricsBox.value
  const el = lineEls.value[idx]
  if (!box || !el) return
  const top = el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2
  box.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' })
}

function wordPct(w: LyricWord): number {
  const t = player.currentTime
  const dur = Math.max(w.d, 0.05)
  if (t >= w.t + dur) return 100
  if (t <= w.t) return 0
  return Math.round(((t - w.t) / dur) * 100)
}

function seekToLine(line: LyricLine) {
  followPausedUntil = 0
  player.seek(line.time + 0.01)
}

function pauseFollow() {
  followPausedUntil = Date.now() + 4500
}

function playAllQueue() {
  if (!player.queue.length) return
  queueOpen.value = false
  player.playAt(0, { autoplay: true })
}

function toggleQueue() {
  moreOpen.value = false
  commentsOpen.value = false
  queueOpen.value = !queueOpen.value
}

async function loadCommentCount() {
  const t = track.value
  if (!t || !t.mixId) {
    commentTotal.value = 0
    return
  }
  try {
    const r = await api.commentCount(t.mixId, t.hash)
    if (track.value?.hash === t.hash) commentTotal.value = Number(r.count) || 0
  } catch {
    // 评论数获取失败不打扰播放
  }
}

async function loadComments(reset = true) {
  const t = track.value
  if (!t) return
  if (!t.mixId) {
    comments.value = []
    commentsError.value = '这首歌没有可用的评论数据'
    commentTotal.value = 0
    return
  }
  const token = ++commentToken
  if (reset) {
    commentsLoading.value = true
    commentsError.value = ''
    comments.value = []
    commentsPage.value = 1
  } else {
    if (!commentsHasMore.value || commentsMore.value) return
    commentsMore.value = true
  }
  const target = reset ? 1 : commentsPage.value + 1
  try {
    const r = await api.comments(t.mixId, target, 20)
    if (token !== commentToken) return
    const list = r.list || []
    if (reset) comments.value = list
    else {
      const seen = new Set(comments.value.map((c) => c.id))
      comments.value = comments.value.concat(list.filter((c) => !seen.has(c.id)))
    }
    commentTotal.value = Math.max(Number(r.count) || 0, comments.value.length)
    commentsPage.value = target
    commentsMaxPage.value = Number(r.maxPage) || target
  } catch (e: any) {
    if (token !== commentToken) return
    if (reset) {
      commentsError.value = e?.message || '评论加载失败'
    } else {
      ui.toast(e?.message || '加载更多评论失败', 'error')
    }
  } finally {
    if (token === commentToken) {
      if (reset) commentsLoading.value = false
      else commentsMore.value = false
    }
  }
}

function toggleComments() {
  moreOpen.value = false
  queueOpen.value = false
  commentsOpen.value = !commentsOpen.value
  if (commentsOpen.value) loadComments(true)
}

function closeComments() {
  commentToken += 1
  commentsOpen.value = false
}

function chooseRate(rate: number) {
  player.setPlaybackRate(rate)
  moreOpen.value = false
  ui.toast(`播放速度已设为 ${rate}x`, 'info', 1500)
}

function chooseSleep(value: number | 'track' | null) {
  player.setSleepTimer(value)
  moreOpen.value = false
}

function closeMore() {
  moreOpen.value = false
}

function openPlaylistModal() {
  const t = track.value
  if (!t) return
  if (t.source === 'local') {
    ui.toast('本地歌曲不支持添加到酷狗歌单', 'info', 2200)
    moreOpen.value = false
    return
  }
  if (!user.loggedIn) {
    ui.toast('请先登录酷狗账号，再添加到歌单', 'info')
    router.push({ name: 'login', query: { redirect: '/player' } })
    return
  }
  ui.openAddToPlaylist(t)
}

async function loadCollectCount(t: Track | null) {
  const seq = ++collectSeq
  collectCount.value = 0
  if (!t || !t.mixId) return
  try {
    const r = await api.collectCount(t.mixId)
    if (seq === collectSeq && track.value?.hash === t.hash) collectCount.value = Number(r.count) || 0
  } catch {}
}

async function onLike() {
  const t = track.value
  if (!t) return
  if (t.source === 'local') {
    ui.toast('本地歌曲不支持同步到酷狗红心', 'info', 2000)
    return
  }
  if (!user.loggedIn) {
    ui.toast('请先登录酷狗账号，再喜欢歌曲', 'info')
    router.push({ name: 'login', query: { redirect: '/player' } })
    return
  }
  const wasLiked = user.isLiked(t)
  const r = await user.toggleLike(t)
  if (r.ok) {
    if (collectCount.value > 0 || wasLiked) collectCount.value = Math.max(0, collectCount.value + (r.liked ? 1 : -1))
    ui.toast(r.liked ? `已喜欢「${t.name}」，同步到酷狗「我喜欢」` : `已取消喜欢「${t.name}」`, 'success', 1900)
  } else if (r.message && r.message !== 'NOT_LOGGED_IN') {
    ui.toast(r.message, 'error', 3400)
  }
}

function playNextCurrent() {
  const t = track.value
  if (t) player.playNext(t)
}

function goArtistPage() {
  const t = track.value
  if (!t) return
  moreOpen.value = false
  if (t.source === 'local') {
    ui.toast('本地歌曲没有酷狗歌手页', 'info', 1800)
    return
  }
  if (t.artistId) router.push({ name: 'artist', params: { id: t.artistId }, query: { name: t.artist } })
  else router.push({ name: 'search', query: { q: t.artist, type: 'singer' } })
}

function goAlbumPage() {
  const t = track.value
  if (!t) return
  moreOpen.value = false
  if (t.source === 'local') {
    ui.toast('本地歌曲没有酷狗专辑页', 'info', 1800)
    return
  }
  if (t.albumId) router.push({ name: 'album', params: { id: t.albumId }, query: { name: t.album, artist: t.artist, cover: t.cover } })
  else if (t.album) router.push({ name: 'search', query: { q: t.album, type: 'album' } })
}

async function copyTrackInfo() {
  const t = track.value
  if (!t) return
  const text = `${t.name} - ${t.artist}${t.album ? `（${t.album}）` : ''}`
  try {
    await navigator.clipboard.writeText(text)
    ui.toast('已复制歌曲信息', 'success', 1600)
  } catch {
    ui.toast('复制失败，请手动选择歌曲信息', 'warning', 2000)
  }
  moreOpen.value = false
}

watch(
  () => track.value?.hash,
  (hash) => {
    const t = track.value
    followPausedUntil = 0
    if (lyricsBox.value) lyricsBox.value.scrollTop = 0
    comments.value = []
    commentsError.value = ''
    commentTotal.value = 0
    commentsPage.value = 1
    commentsMaxPage.value = 1
    if (!t) {
      loadToken++
      lyricsRaw.value = ''
      lyricsState.value = 'idle'
      collectSeq++
      collectCount.value = 0
      return
    }
    if (hash) {
      loadLyrics(t)
      loadCommentCount()
      loadCollectCount(t)
      if (commentsOpen.value) loadComments(true)
    }
  },
  { immediate: true }
)

watch(activeIndex, (idx) => {
  if (idx < 0) return
  nextTick(() => scrollToIndex(idx, true))
})

onMounted(() => {
  document.addEventListener('fullscreenchange', onFullscreenChange)
  document.addEventListener('click', closeMore)
  window.addEventListener('keydown', onWindowKeydown)
  isFullscreen.value = Boolean(document.fullscreenElement)
})

onBeforeUnmount(() => {
  loadToken++
  commentToken++
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  document.removeEventListener('click', closeMore)
  window.removeEventListener('keydown', onWindowKeydown)
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
})
</script>

<template>
  <div ref="rootEl" class="player-view" :class="{ 'is-empty': !track }">
    <template v-if="track">
      <!-- 背景：当前封面高斯模糊 + 暗色渐层 -->
      <div class="pv-bg" aria-hidden="true">
        <Transition name="pv-bg-fade">
          <div :key="track.hash || track.name" class="pv-bg-img" :style="bgStyle"></div>
        </Transition>
        <div class="pv-bg-scrim"></div>
      </div>

      <!-- 顶栏 -->
      <header class="pv-top">
        <button class="pv-ghost-btn" type="button" title="退出沉浸播放 (Esc)" @click="exitImmersive">
          <ArrowLeft :size="16" />
          退出沉浸
        </button>
        <div class="pv-top-actions">
          <button class="pv-ghost-btn" :class="{ active: commentsOpen }" type="button" title="查看歌曲评论" @click="toggleComments">
            <LxIcon name="comment" :size="15" />
            评论
            <span v-if="commentTotal > 0" class="pv-count tabular">{{ formatCount(commentTotal) }}</span>
          </button>
          <button class="pv-ghost-btn" type="button" title="添加到歌单" @click="openPlaylistModal">
            <LxIcon name="add-2" :size="17" />
            添加到歌单
          </button>
          <div class="pv-more-wrap">
            <button
              class="pv-icon-btn"
              :class="{ active: moreOpen }"
              type="button"
              title="更多：倍速 / 定时关闭"
              @click.stop="moreOpen = !moreOpen"
            >
              <MoreHorizontal :size="18" />
            </button>
            <Transition name="pv-pop">
              <div v-if="moreOpen" class="pv-more-menu" role="menu" @click.stop>
                <div class="pv-menu-block">
                  <div class="pv-menu-title">
                    <span><Gauge :size="14" /></span>
                    播放速度
                    <em v-if="player.playbackRate !== 1">{{ rateLabel }}</em>
                  </div>
                  <div class="pv-menu-pills">
                    <button
                      v-for="rate in RATE_OPTIONS"
                      :key="rate"
                      class="pv-menu-pill"
                      :class="{ active: player.playbackRate === rate }"
                      type="button"
                      @click="chooseRate(rate)"
                    >
                      {{ rate }}x
                    </button>
                  </div>
                </div>
                <div class="pv-menu-block">
                  <div class="pv-menu-title">
                    <span><Timer :size="14" /></span>
                    定时关闭
                    <em v-if="sleepLabel">剩余 {{ sleepLabel }}</em>
                  </div>
                  <div class="pv-menu-list">
                    <button
                      v-for="opt in SLEEP_OPTIONS"
                      :key="String(opt.value)"
                      class="pv-menu-row"
                      :class="{ active: activeSleepValue === opt.value }"
                      type="button"
                      @click="chooseSleep(opt.value)"
                    >
                      <span class="pv-menu-radio" />
                      {{ opt.label }}
                    </button>
                  </div>
                </div>
                <div class="pv-menu-block">
                  <div class="pv-menu-title">
                    <span><Disc3 :size="14" /></span>
                    歌曲与页面
                  </div>
                  <div class="pv-menu-links">
                    <button class="pv-menu-link" type="button" @click="goArtistPage">查看歌手</button>
                    <button class="pv-menu-link" type="button" :disabled="!track.album" @click="goAlbumPage">查看专辑</button>
                    <button class="pv-menu-link" type="button" @click="copyTrackInfo">复制歌曲信息</button>
                  </div>
                </div>
              </div>
            </Transition>
          </div>
          <button
            class="pv-ghost-btn pv-super-entry"
            type="button"
            title="超级沉浸：Mineradio 风格粒子舞台 / 3D 歌词 / 3D 歌单架"
            @click="superOpen = true"
          >
            <Sparkles :size="15" />
            超级沉浸
          </button>
          <button
            class="pv-icon-btn"
            type="button"
            :title="isFullscreen ? '退出全屏' : '全屏'"
            @click="toggleFullscreen"
          >
            <component :is="isFullscreen ? Minimize2 : Maximize2" :size="17" />
          </button>
          <button
            class="pv-ghost-btn"
            :class="{ active: queueOpen }"
            type="button"
            :title="`播放队列（${player.queue.length} 首）`"
            @click="toggleQueue"
          >
            <ListMusic :size="15" />
            播放队列
            <span class="pv-count tabular">{{ player.queue.length }}</span>
          </button>
        </div>
      </header>

      <!-- 舞台：封面 + 歌词 -->
      <main class="pv-stage">
        <section class="pv-left">
          <Transition name="pv-cover" mode="out-in">
            <div :key="track.hash || track.name" class="pv-cover-box">
              <CoverImage :src="track.cover" :alt="track.name" rounded="none" :icon-size="56" />
            </div>
          </Transition>

          <div class="pv-info">
            <div class="pv-title-row">
              <h1 class="pv-title selectable">{{ track.name }}</h1>
              <span v-if="track.vip" class="badge-vip">VIP</span>
            </div>
            <p class="pv-artist">
              <RouterLink v-if="track.artistId && track.source !== 'local'" class="pv-link selectable" :to="{ name: 'artist', params: { id: track.artistId }, query: { name: track.artist } }" :title="`查看歌手：${track.artist}`">{{ track.artist }}</RouterLink>
              <span v-else class="selectable">{{ track.artist }}</span>
            </p>
            <p v-if="track.album" class="pv-album" :title="track.album">
              <RouterLink
                v-if="track.albumId && track.source !== 'local'"
                class="pv-link selectable"
                :to="{ name: 'album', params: { id: track.albumId }, query: { name: track.album, artist: track.artist, cover: track.cover } }"
              >{{ track.album }}</RouterLink>
              <span v-else class="selectable">{{ track.album }}</span>
            </p>
            <div class="pv-chips">
              <span class="pv-chip">{{ qualityText }}</span>
              <span v-if="player.trial" class="pv-chip is-warn">试听片段</span>
              <span v-if="player.queue.length" class="pv-chip">
                第 {{ player.currentIndex + 1 }} / {{ player.queue.length }} 首
              </span>
            </div>
            <div class="pv-actions">
              <button
                class="pv-ghost-btn pv-like-btn"
                :class="{ liked: user.isLiked(track), busy: user.isLikeBusy(track) }"
                type="button"
                :title="user.isLiked(track) ? '取消喜欢' : '喜欢（红心，同步到酷狗「我喜欢」）'"
                :disabled="user.isLikeBusy(track)"
                @click="onLike"
              >
                <Loader2 v-if="user.isLikeBusy(track)" :size="15" class="spin" />
                <Heart v-else :size="15" :fill="user.isLiked(track) ? 'currentColor' : 'none'" />
                {{ user.isLiked(track) ? '已喜欢' : '喜欢' }}
                <span v-if="collectCount > 0" class="pv-count tabular">{{ formatCount(collectCount) }}</span>
              </button>
              <button class="pv-ghost-btn" type="button" @click="openPlaylistModal">
                <ListPlus :size="15" />
                添加到歌单
              </button>
              <button class="pv-ghost-btn" type="button" @click="playNextCurrent">
                <ListEnd :size="15" />
                下一首播放
              </button>
            </div>
            <p v-if="player.trial" class="pv-tip">当前账号只能听到试听片段。登录酷狗账号，或开通会员后可听完整版。</p>
          </div>
        </section>

        <section class="pv-lyrics-wrap" aria-label="歌词">
          <div ref="lyricsBox" class="pv-lyrics" @wheel.passive="pauseFollow" @touchstart.passive="pauseFollow">
            <div v-if="lyricsState === 'loading'" class="lyrics-state">
              <Loader2 :size="22" class="spin" />
              <span>歌词加载中…</span>
            </div>

            <div v-else-if="lyricsState === 'none'" class="lyrics-state">
              <MessageSquareOff :size="26" :stroke-width="1.6" />
              <span class="ls-title">暂无歌词</span>
              <span v-if="lyricsMessage" class="ls-sub selectable">{{ lyricsMessage }}</span>
              <button class="link-btn ls-retry" type="button" @click="retryLyrics">
                <RefreshCw :size="13" />
                重试
              </button>
            </div>

            <div v-else-if="lyricsState === 'ok' && !lines.length" class="lyrics-state">
              <MessageSquareOff :size="26" :stroke-width="1.6" />
              <span class="ls-title">歌词内容为空</span>
              <span class="ls-sub">这首歌返回的歌词解析后没有可显示的行。</span>
            </div>

            <template v-else-if="lyricsState === 'ok'">
              <div
                v-for="(line, i) in lines"
                :key="`${i}-${line.time}`"
                :ref="(el) => setLineEl(el, i)"
                class="lyric-line"
                :class="{ active: i === activeIndex, passed: i < activeIndex }"
                role="button"
                tabindex="0"
                :title="`从 ${line.time.toFixed(1)} 秒开始播放`"
                @click="seekToLine(line)"
                @keydown.enter.prevent="seekToLine(line)"
              >
                <template v-if="i === activeIndex && line.words.length">
                  <span v-for="(w, wi) in line.words" :key="wi" class="lw" :style="{ '--wp': wordPct(w) + '%' }">{{ w.text }}</span>
                </template>
                <template v-else>{{ line.text }}</template>
              </div>
            </template>

            <div v-else class="lyrics-state">
              <span>歌词会在这里显示</span>
            </div>
          </div>
        </section>
      </main>

      <!-- 底栏：LX Music 风格播放控制 -->
      <footer class="pv-bottom">
        <div class="pv-bottom-main">
          <div class="pv-tool-row">
            <div class="pv-tools">
              <button
                class="pv-tool-btn"
                type="button"
                title="定位到当前歌词"
                :disabled="!lines.length || activeIndex < 0"
                @click="locateLyrics"
              >
                <LxIcon name="text" :size="17" />
              </button>
              <button
                class="pv-tool-btn"
                :class="{ active: commentsOpen }"
                type="button"
                :title="commentsOpen ? '关闭评论' : '查看歌曲评论'"
                @click="toggleComments"
              >
                <LxIcon name="comment" :size="17" />
                <span v-if="commentTotal" class="pv-tool-count tabular">{{ formatCount(commentTotal) }}</span>
              </button>
              <button class="pv-tool-btn" type="button" title="添加到歌单" @click="openPlaylistModal">
                <LxIcon name="add-2" :size="18" />
              </button>
              <button class="pv-tool-btn" type="button" title="均衡器与音效设置" @click="goEqualizer">
                <LxIcon name="audio-wave" :size="17" />
              </button>
              <button class="pv-tool-btn" type="button" :title="modeLabel" @click="player.cycleMode()">
                <LxIcon :name="modeIcon" :size="19" />
                <span class="pv-tool-label">{{ playModeLabel(player.mode) }}</span>
              </button>
              <button
                class="pv-tool-btn pv-vol-btn"
                type="button"
                :title="player.muted ? '取消静音' : '静音'"
                @click="player.toggleMute()"
              >
                <component :is="volumeIcon" :size="17" />
              </button>
              <input
                class="pv-slider pv-vol"
                type="range"
                min="0"
                max="1"
                step="0.01"
                :value="player.muted ? 0 : player.volume"
                :style="{ '--p': volPct + '%' }"
                aria-label="音量"
                @input="onVolume"
              />
            </div>
            <div class="pv-tools-extra">
              <span v-if="player.trial" class="pv-trial-pill" title="当前只能播放试听片段">试听</span>
              <button
                class="pv-quality-pill"
                type="button"
                :title="`当前音质：${qualityText}（点击去设置里修改）`"
                @click="router.push('/settings')"
              >
                {{ qualityText }}
              </button>
            </div>
          </div>
          <div class="pv-progress-line">
            <input
              class="pv-slider pv-progress-slider"
              type="range"
              min="0"
              :max="player.duration > 0 ? player.duration : 1"
              step="0.1"
              :value="progressValue"
              :style="{ '--p': progressPct + '%' }"
              aria-label="播放进度"
              @input="onSeek"
            />
          </div>
          <div class="pv-progress-meta">
            <span class="pv-status">
              <span class="pv-status-dot" :class="{ on: player.playing }"></span>
              {{ player.playing ? '播放中' : '已暂停' }}
              <template v-if="player.queue.length"> · 第 {{ Math.max(player.currentIndex, 0) + 1 }} / {{ player.queue.length }} 首</template>
            </span>
            <span class="tabular">{{ formatDuration(player.currentTime) }} / {{ formatDuration(track ? player.duration : 0) }}</span>
          </div>
        </div>

        <div class="pv-play-controls" aria-label="播放控制">
          <button
            class="pv-big-btn"
            type="button"
            title="上一首 (Ctrl + ←)"
            :disabled="!player.queue.length"
            @click="player.prev()"
          >
            <LxIcon name="prevMusic" :size="38" />
          </button>
          <button
            class="pv-big-btn is-play"
            type="button"
            :title="player.playing ? '暂停 (空格)' : '播放 (空格)'"
            :disabled="!player.queue.length && !track"
            @click="player.togglePlay()"
          >
            <Loader2 v-if="player.loadingTrack" :size="26" class="spin" />
            <LxIcon
              v-else
              :name="player.playing ? 'pause' : 'play'"
              :size="46"
              :class="{ 'pv-play-glyph': !player.playing }"
            />
          </button>
          <button
            class="pv-big-btn"
            type="button"
            title="下一首 (Ctrl + →)"
            :disabled="!player.queue.length"
            @click="player.next()"
          >
            <LxIcon name="nextMusic" :size="38" />
          </button>
        </div>
      </footer>

      <!-- 队列抽屉 -->
      <Transition name="pv-fade">
        <div v-if="queueOpen" class="pv-queue-backdrop" @click="queueOpen = false"></div>
      </Transition>
      <Transition name="pv-slide">
        <aside v-if="queueOpen" class="pv-queue-panel" aria-label="播放队列">
          <header class="pv-queue-head">
            <span class="pv-queue-title">播放队列 <em class="tabular">{{ player.queue.length }}</em></span>
            <div class="pv-queue-head-actions">
              <button class="pv-icon-btn" type="button" title="清空队列" :disabled="!player.queue.length" @click="player.clearQueue()">
                <Trash2 :size="15" />
              </button>
              <button class="pv-icon-btn" type="button" title="关闭队列" @click="queueOpen = false">
                <X :size="17" />
              </button>
            </div>
          </header>
          <div class="pv-queue-body">
            <QueueList />
          </div>
          <button v-if="player.queue.length" class="pv-queue-play" type="button" @click="playAllQueue">
            <ListMusic :size="14" />
            从第一首开始播放
          </button>
        </aside>
      </Transition>

      <!-- 评论抽屉 -->
      <Transition name="pv-fade">
        <div v-if="commentsOpen" class="pv-queue-backdrop" @click="closeComments"></div>
      </Transition>
      <Transition name="pv-slide">
        <aside v-if="commentsOpen" class="pv-queue-panel pv-comments-panel" aria-label="歌曲评论">
          <header class="pv-queue-head">
            <span class="pv-queue-title">评论 <em class="tabular">{{ commentTotal }}</em></span>
            <div class="pv-queue-head-actions">
              <button class="pv-icon-btn" type="button" title="刷新评论" :disabled="commentsLoading" @click="loadComments(true)">
                <RefreshCw :size="15" :class="{ spin: commentsLoading }" />
              </button>
              <button class="pv-icon-btn" type="button" title="关闭评论" @click="closeComments">
                <X :size="17" />
              </button>
            </div>
          </header>
          <div class="pv-comments-body">
            <div v-if="commentsLoading && !comments.length" class="pv-comments-state">
              <Loader2 :size="22" class="spin" />
              <span>正在加载评论…</span>
            </div>
            <div v-else-if="commentsError && !comments.length" class="pv-comments-state">
              <MessageSquareOff :size="26" :stroke-width="1.6" />
              <span>{{ commentsError }}</span>
              <button class="pv-comment-retry" type="button" @click="loadComments(true)">重试</button>
            </div>
            <div v-else-if="!comments.length" class="pv-comments-state">
              <MessageCircle :size="26" :stroke-width="1.6" />
              <span>这首歌还没有评论，来听歌吧</span>
            </div>
            <template v-else>
              <article v-for="c in comments" :key="c.id" class="pv-comment">
                <span class="pv-comment-avatar">
                  <CoverImage :src="c.avatar" :alt="c.nickname" rounded="full" :icon-size="16" />
                </span>
                <div class="pv-comment-main">
                  <div class="pv-comment-head">
                    <span class="pv-comment-name">{{ c.nickname }}</span>
                    <span class="pv-comment-time">{{ c.time }}<template v-if="c.location"> · {{ c.location }}</template></span>
                  </div>
                  <p class="pv-comment-text selectable">{{ c.content }}</p>
                  <div class="pv-comment-foot">
                    <span class="pv-comment-like"><ThumbsUp :size="13" /> {{ c.likes || '赞' }}</span>
                    <span v-if="c.replies" class="pv-comment-reply">{{ c.replies }} 条回复</span>
                  </div>
                </div>
              </article>
              <div class="pv-comment-more">
                <button v-if="commentsHasMore" class="pv-queue-play" type="button" :disabled="commentsMore" @click="loadComments(false)">
                  <Loader2 v-if="commentsMore" :size="14" class="spin" />
                  <span v-else>加载更多评论</span>
                </button>
                <span v-else class="pv-comment-end">已显示全部 {{ comments.length }} 条热门评论</span>
              </div>
            </template>
          </div>
        </aside>
      </Transition>
    </template>

    <!-- 空状态 -->
    <div v-else class="pv-empty">
      <span class="pv-empty-icon"><Disc3 :size="30" /></span>
      <h3>现在没有正在播放的歌曲</h3>
      <p>去发现音乐或搜索里挑一首，播放器会进入沉浸播放页：模糊封面铺满整窗，左侧大封面，右侧大字歌词。</p>
      <RouterLink to="/" class="pv-empty-btn">
        <Play :size="14" fill="currentColor" :stroke-width="0" />
        去发现音乐
      </RouterLink>
    </div>

    <SuperImmersive
      v-if="superOpen && track"
      :lyrics-raw="lyricsRaw"
      :lyrics-state="lyricsState"
      :lyrics-message="lyricsMessage"
      @close="superOpen = false"
    />
  </div>
</template>

<style scoped>
.player-view {
  position: relative;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #0b0f13;
  color: #f2f6f9;
  --lyric-fill: #ffffff;
  --lyric-dim: rgba(255, 255, 255, 0.42);
  --surface-3: #232a31;
  --text-3: #8b97a3;
  --accent-text: #7bcbf6;
  --gold: #e7b96a;
}
.player-view.is-empty {
  background: radial-gradient(900px 520px at 30% 18%, #1b2b39 0%, #0e1318 60%, #090c0f 100%);
  align-items: center;
  justify-content: center;
}

/* 背景 */
.pv-bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  background: radial-gradient(80% 60% at 28% 28%, #223242 0%, #10151a 62%, #0a0d10 100%);
  pointer-events: none;
}
.pv-bg-img {
  position: absolute;
  inset: -10%;
  background-size: cover;
  background-position: center;
  filter: blur(72px) saturate(135%) brightness(0.5);
  transform: scale(1.18);
  will-change: opacity;
}
.pv-bg-scrim {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(120% 95% at 28% 34%, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.3) 100%),
    linear-gradient(180deg, rgba(6, 9, 12, 0.58) 0%, rgba(6, 9, 12, 0.22) 30%, rgba(6, 9, 12, 0.32) 60%, rgba(5, 8, 11, 0.9) 100%);
}
.pv-bg-fade-enter-active,
.pv-bg-fade-leave-active {
  transition: opacity 0.9s var(--ease);
}
.pv-bg-fade-enter-from,
.pv-bg-fade-leave-to {
  opacity: 0;
}

/* 顶栏 */
.pv-top {
  position: relative;
  z-index: 25;
  flex: none;
  height: 62px;
  padding: 0 clamp(20px, 3vw, 40px);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.pv-top-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pv-ghost-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: var(--radius-md);
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.07);
  color: rgba(255, 255, 255, 0.86);
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  transition: background-color 0.14s var(--ease), color 0.14s var(--ease), border-color 0.14s var(--ease);
}
.pv-ghost-btn:hover {
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
}
.pv-ghost-btn.active {
  background: rgba(61, 174, 233, 0.22);
  border-color: rgba(123, 203, 246, 0.38);
  color: #d9f0fd;
}
.pv-count {
  min-width: 16px;
  padding: 1px 4px;
  border-radius: 99px;
  background: rgba(255, 255, 255, 0.14);
  font-size: 10.5px;
  text-align: center;
}
.pv-super-entry {
  border-color: rgba(var(--accent-rgb, 61, 174, 233), 0.36);
  background: linear-gradient(135deg, rgba(61, 174, 233, 0.22), rgba(123, 203, 246, 0.1));
  color: #e2f3fd;
}
.pv-super-entry:hover {
  border-color: rgba(123, 203, 246, 0.6);
  background: linear-gradient(135deg, rgba(61, 174, 233, 0.34), rgba(123, 203, 246, 0.18));
  color: #fff;
}
.pv-icon-btn {
  width: 34px;
  height: 34px;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: rgba(255, 255, 255, 0.82);
  transition: background-color 0.13s var(--ease), color 0.13s var(--ease), opacity 0.13s var(--ease);
}
.pv-icon-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
}
.pv-icon-btn:disabled {
  opacity: 0.32;
  cursor: default;
}

/* 舞台 */
.pv-stage {
  position: relative;
  z-index: 2;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(260px, 380px) minmax(0, 1fr);
  gap: clamp(36px, 6vw, 96px);
  align-items: center;
  padding: 0 clamp(28px, 5.5vw, 84px) 6px;
}

/* 左：大封面 + 歌曲信息 */
.pv-left {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 20px;
  min-width: 0;
  min-height: 0;
}
.pv-cover-box {
  width: min(37vh, 30vw, 368px);
  aspect-ratio: 1 / 1;
  flex: none;
  border-radius: 14px;
  overflow: hidden;
  background: #232a31;
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.1),
    0 32px 80px rgba(0, 0, 0, 0.55),
    0 6px 20px rgba(0, 0, 0, 0.35);
}
.pv-cover-enter-active,
.pv-cover-leave-active {
  transition: opacity 0.22s var(--ease), transform 0.22s var(--ease);
}
.pv-cover-enter-from {
  opacity: 0;
  transform: scale(0.965);
}
.pv-cover-leave-to {
  opacity: 0;
  transform: scale(1.02);
}
.pv-info {
  width: 100%;
  max-width: 380px;
  text-align: center;
  min-width: 0;
}
.pv-title-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-width: 0;
}
.pv-title {
  margin: 0;
  min-width: 0;
  font-size: 25px;
  font-weight: 680;
  letter-spacing: -0.015em;
  line-height: 1.3;
  color: #fff;
  overflow-wrap: anywhere;
}
.pv-artist {
  margin: 7px 0 0;
  font-size: 14.5px;
  color: rgba(255, 255, 255, 0.74);
  overflow-wrap: anywhere;
}
.pv-album {
  margin: 4px 0 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.44);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pv-chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin-top: 13px;
}
.pv-chip {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.8);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.01em;
}
.pv-chip.is-warn {
  color: #ffd28c;
  background: rgba(240, 160, 60, 0.16);
  border-color: rgba(240, 160, 60, 0.28);
}
.pv-actions {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 15px;
}
.pv-tip {
  margin: 11px auto 0;
  max-width: 320px;
  font-size: 11.5px;
  line-height: 1.65;
  color: rgba(255, 255, 255, 0.46);
}

/* 右：歌词 */
.pv-lyrics-wrap {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  height: 100%;
  overflow: hidden;
}
.pv-lyrics {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 38% 18px 46%;
  scrollbar-width: none;
  mask-image: linear-gradient(to bottom, transparent 0, #000 13%, #000 86%, transparent 100%);
  -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 13%, #000 86%, transparent 100%);
}
.pv-lyrics::-webkit-scrollbar {
  display: none;
}
.lyrics-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 40px 12px;
  text-align: center;
  font-size: 13.5px;
  color: rgba(255, 255, 255, 0.5);
  min-height: 240px;
}
.ls-title {
  font-size: 15px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.82);
}
.ls-sub {
  font-size: 12.5px;
  max-width: 320px;
  line-height: 1.6;
}
.ls-retry {
  margin-top: 4px;
  font-size: 12.5px;
  color: #7bcbf6;
}
.lyric-line {
  padding: 10px 14px;
  margin: 0 -14px;
  border-radius: 8px;
  font-size: 17px;
  font-weight: 500;
  line-height: 1.6;
  letter-spacing: 0.005em;
  color: rgba(255, 255, 255, 0.46);
  text-align: left;
  cursor: pointer;
  overflow-wrap: anywhere;
  transition: color 0.22s var(--ease), background-color 0.14s var(--ease);
}
.lyric-line:hover {
  background: rgba(255, 255, 255, 0.07);
  color: rgba(255, 255, 255, 0.86);
}
.lyric-line.passed {
  color: rgba(255, 255, 255, 0.27);
}
.lyric-line.active {
  color: #fff;
  font-size: 25px;
  font-weight: 700;
  letter-spacing: 0.01em;
  line-height: 1.5;
  padding-top: 14px;
  padding-bottom: 14px;
  text-shadow: 0 2px 24px rgba(0, 0, 0, 0.35);
}
.lw {
  display: inline;
  background-image: linear-gradient(
    90deg,
    #fff 0%,
    #fff var(--wp, 0%),
    rgba(255, 255, 255, 0.45) var(--wp, 0%),
    rgba(255, 255, 255, 0.45) 100%
  );
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: transparent;
}

/* 底栏（LX Music 播放详情页布局） */
.pv-bottom {
  position: relative;
  z-index: 3;
  flex: none;
  height: 106px;
  padding: 10px clamp(20px, 3vw, 38px) 11px;
  display: flex;
  align-items: center;
  gap: clamp(16px, 2.4vw, 30px);
  background: rgba(7, 10, 13, 0.58);
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(22px) saturate(1.15);
  -webkit-backdrop-filter: blur(22px) saturate(1.15);
}
.pv-bottom-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pv-tool-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}
.pv-tools {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
}
.pv-tool-btn {
  height: 28px;
  padding: 0 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: rgba(255, 255, 255, 0.55);
  font-size: 11.5px;
  cursor: pointer;
  transition: color 0.13s var(--ease), background-color 0.13s var(--ease);
  flex: none;
}
.pv-tool-btn:hover:not(:disabled) {
  color: rgba(255, 255, 255, 0.92);
  background: rgba(255, 255, 255, 0.075);
}
.pv-tool-btn:disabled {
  opacity: 0.35;
  cursor: default;
}
.pv-tool-btn.active {
  color: #7bcbf6;
}
.pv-tool-label {
  font-size: 11.5px;
  white-space: nowrap;
}
.pv-tool-count {
  font-size: 11px;
  line-height: 1;
}
.pv-tools-extra {
  display: flex;
  align-items: center;
  gap: 7px;
  flex: none;
}
.pv-progress-line {
  display: flex;
  align-items: center;
  width: 100%;
  min-width: 0;
}
.pv-progress-slider {
  width: 100%;
  height: 18px;
}
.pv-progress-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 15px;
  font-size: 11px;
  line-height: 1.2;
  color: rgba(255, 255, 255, 0.5);
  letter-spacing: 0.01em;
}
.pv-status {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pv-status-dot {
  width: 5px;
  height: 5px;
  margin-right: 6px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.3);
  flex: none;
}
.pv-status-dot.on {
  background: #3daee9;
  box-shadow: 0 0 8px rgba(61, 174, 233, 0.85);
}

/* 深色滑块 */
.pv-slider {
  -webkit-appearance: none;
  appearance: none;
  height: 16px;
  margin: 0;
  background: transparent;
  cursor: pointer;
  --p: 0%;
}
.pv-slider::-webkit-slider-runnable-track {
  height: 3px;
  border-radius: 99px;
  background: linear-gradient(
    to right,
    #3daee9 0%,
    #3daee9 var(--p),
    rgba(255, 255, 255, 0.2) var(--p),
    rgba(255, 255, 255, 0.2) 100%
  );
}
.pv-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 11px;
  height: 11px;
  margin-top: -4px;
  border-radius: 50%;
  background: #fff;
  border: none;
  box-shadow: 0 1px 5px rgba(0, 0, 0, 0.45);
  transition: transform 0.12s var(--ease);
}
.pv-slider:hover::-webkit-slider-thumb,
.pv-slider:active::-webkit-slider-thumb {
  transform: scale(1.18);
}
.pv-vol {
  width: 82px;
  flex: none;
  margin-left: 2px;
}
.pv-trial-pill {
  height: 20px;
  padding: 0 6px;
  display: inline-flex;
  align-items: center;
  border-radius: 4px;
  background: rgba(240, 160, 60, 0.18);
  color: #ffd28c;
  font-size: 11px;
  font-weight: 600;
  flex: none;
}
.pv-quality-pill {
  height: 22px;
  padding: 0 8px;
  display: inline-flex;
  align-items: center;
  border-radius: 4px;
  border: 1px solid rgba(61, 174, 233, 0.32);
  background: rgba(61, 174, 233, 0.16);
  color: #cfeafd;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  white-space: nowrap;
  transition: background-color 0.13s var(--ease);
}
.pv-quality-pill:hover {
  background: rgba(61, 174, 233, 0.28);
}
.pv-play-controls {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  color: #3daee9;
}
.pv-big-btn {
  width: 52px;
  height: 52px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: #3daee9;
  cursor: pointer;
  transition: background-color 0.13s var(--ease), transform 0.1s var(--ease), opacity 0.13s var(--ease);
}
.pv-big-btn:hover:not(:disabled) {
  background: rgba(61, 174, 233, 0.13);
}
.pv-big-btn:active:not(:disabled) {
  transform: scale(0.94);
}
.pv-big-btn:disabled {
  opacity: 0.35;
  cursor: default;
}
.pv-big-btn.is-play {
  width: 62px;
  height: 62px;
}
.pv-big-btn .lx-icon {
  filter: drop-shadow(0 3px 10px rgba(61, 174, 233, 0.28));
}
.pv-play-glyph {
  margin-left: 3px;
}

/* 队列抽屉 */
.pv-queue-backdrop {
  position: absolute;
  inset: 0;
  z-index: 30;
  background: rgba(3, 6, 9, 0.46);
}
.pv-queue-panel {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 31;
  width: min(384px, 40vw);
  display: flex;
  flex-direction: column;
  background: rgba(16, 21, 27, 0.985);
  backdrop-filter: blur(28px) saturate(1.15);
  -webkit-backdrop-filter: blur(26px) saturate(1.15);
  border-left: 1px solid rgba(255, 255, 255, 0.1);
  box-shadow: -24px 0 64px rgba(0, 0, 0, 0.45);
  --surface: #1d232b;
  --surface-2: #232a33;
  --surface-3: #2c343e;
  --surface-hover: rgba(255, 255, 255, 0.07);
  --border: rgba(255, 255, 255, 0.12);
  --border-soft: rgba(255, 255, 255, 0.08);
  --text: #eef2f6;
  --text-2: #b7c2cd;
  --text-3: #8894a0;
  --accent-text: #7bcbf6;
  --accent-soft: rgba(123, 203, 246, 0.18);
  --accent-softer: rgba(123, 203, 246, 0.1);
  --danger: #e57480;
  --danger-soft: rgba(229, 116, 128, 0.16);
}
.pv-queue-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 56px;
  padding: 0 12px 0 18px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
.pv-queue-title {
  font-size: 14px;
  font-weight: 600;
  color: #eef2f6;
}
.pv-queue-title em {
  margin-left: 4px;
  font-style: normal;
  font-weight: 400;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
}
.pv-queue-head-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}
.pv-queue-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 6px 8px;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.2) transparent;
}
.pv-queue-play {
  flex: none;
  align-self: flex-start;
  margin: 8px 12px 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: var(--radius-md);
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.08);
  color: #dce9f3;
  font-size: 12.5px;
  font-weight: 500;
  transition: background-color 0.13s var(--ease), color 0.13s var(--ease);
}
.pv-queue-play:hover {
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
}
.pv-fade-enter-active,
.pv-fade-leave-active {
  transition: opacity 0.22s var(--ease);
}
.pv-fade-enter-from,
.pv-fade-leave-to {
  opacity: 0;
}
.pv-slide-enter-active,
.pv-slide-leave-active {
  transition: transform 0.28s var(--ease);
}
.pv-slide-enter-from,
.pv-slide-leave-to {
  transform: translateX(100%);
}


/* 顶栏更多菜单 */
.pv-more-wrap {
  position: relative;
  display: inline-flex;
}
.pv-icon-btn.active {
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
}
.pv-more-menu {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  width: 292px;
  z-index: 40;
  padding: 14px;
  border-radius: 14px;
  background: rgba(16, 21, 27, 0.985);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 24px 54px rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(24px) saturate(1.15);
  -webkit-backdrop-filter: blur(24px) saturate(1.15);
  text-align: left;
}
.pv-menu-block + .pv-menu-block {
  margin-top: 14px;
  padding-top: 13px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}
.pv-menu-title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 9px;
  font-size: 12.5px;
  font-weight: 600;
  color: #dce7f0;
}
.pv-menu-title span {
  display: inline-flex;
  color: #7bcbf6;
}
.pv-menu-title em {
  margin-left: auto;
  font-style: normal;
  font-size: 11px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.45);
}
.pv-menu-pills {
  display: flex;
  align-items: center;
  gap: 6px;
}
.pv-menu-pill {
  flex: 1;
  height: 30px;
  border-radius: 99px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  color: #cfdae4;
  font-size: 12px;
  font-weight: 550;
  font-variant-numeric: tabular-nums;
  transition: background-color 0.13s var(--ease), color 0.13s var(--ease), border-color 0.13s var(--ease);
}
.pv-menu-pill:hover {
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}
.pv-menu-pill.active {
  background: rgba(61, 174, 233, 0.22);
  border-color: rgba(61, 174, 233, 0.6);
  color: #d6efff;
  font-weight: 650;
}
.pv-menu-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.pv-menu-row {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  height: 32px;
  padding: 0 8px;
  border-radius: 8px;
  font-size: 12.5px;
  color: #c3ced8;
  text-align: left;
  transition: background-color 0.12s var(--ease), color 0.12s var(--ease);
}
.pv-menu-row:hover {
  background: rgba(255, 255, 255, 0.07);
  color: #fff;
}
.pv-menu-radio {
  width: 13px;
  height: 13px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 255, 255, 0.32);
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  transition: border-color 0.13s;
}
.pv-menu-row.active {
  color: #eaf6ff;
  font-weight: 600;
}
.pv-menu-row.active .pv-menu-radio {
  border-color: #3daee9;
}
.pv-menu-row.active .pv-menu-radio::after {
  content: '';
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #3daee9;
}
.pv-pop-enter-active,
.pv-pop-leave-active {
  transition: opacity 0.16s var(--ease), transform 0.16s var(--ease);
  transform-origin: top right;
}
.pv-pop-enter-from,
.pv-pop-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.97);
}

/* 评论抽屉 */
.pv-comments-panel {
  width: min(430px, 44vw);
}
.pv-comments-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 0 12px;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.2) transparent;
}
.pv-comments-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 9px;
  padding: 60px 22px;
  text-align: center;
  font-size: 12.5px;
  line-height: 1.7;
  color: rgba(255, 255, 255, 0.5);
}
.pv-comment-retry {
  height: 28px;
  padding: 0 13px;
  border-radius: 99px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.08);
  color: #d6e3ee;
  font-size: 12px;
}
.pv-comment {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 14px 16px 13px;
}
.pv-comment + .pv-comment {
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}
.pv-comment-avatar {
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.08);
}
.pv-comment-main {
  flex: 1;
  min-width: 0;
}
.pv-comment-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin-bottom: 5px;
}
.pv-comment-name {
  font-size: 12.5px;
  font-weight: 600;
  color: #edf3f8;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pv-comment-time {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.36);
  white-space: nowrap;
}
.pv-comment-text {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.68;
  color: rgba(238, 245, 251, 0.92);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.pv-comment-foot {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 8px;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.42);
}
.pv-comment-like {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.pv-comment-more {
  display: flex;
  justify-content: center;
  padding: 8px 16px 4px;
}
.pv-comment-more .pv-queue-play {
  margin: 0;
}
.pv-comment-end {
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.34);
  padding: 6px 0;
}
@media (max-width: 1120px) {
  .pv-comments-panel {
    width: min(390px, 46vw);
  }
  .pv-top-actions {
    gap: 4px;
  }
}

/* 空状态 */
.pv-empty {
  position: relative;
  z-index: 2;
  max-width: 440px;
  padding: 24px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
}
.pv-empty-icon {
  width: 64px;
  height: 64px;
  margin-bottom: 6px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #a9cde2;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.1);
}
.pv-empty h3 {
  margin: 0;
  font-size: 19px;
  font-weight: 650;
  color: #f3f7fa;
}
.pv-empty p {
  margin: 0;
  font-size: 13px;
  line-height: 1.75;
  color: rgba(255, 255, 255, 0.55);
}
.pv-empty-btn {
  margin-top: 8px;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 36px;
  padding: 0 16px;
  border-radius: var(--radius-md);
  background: #3daee9;
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  transition: background-color 0.13s var(--ease);
}
.pv-empty-btn:hover {
  background: #52bbf1;
}

@media (max-width: 1120px) {
  .pv-stage {
    gap: 42px;
    padding: 0 34px 6px;
  }
  .pv-tool-label,
  .pv-vol,
  .pv-vol-btn {
    display: none;
  }
}
@media (max-height: 740px) {
  .pv-top {
    height: 54px;
  }
  .pv-cover-box {
    width: min(34vh, 27vw, 300px);
  }
  .pv-left {
    gap: 14px;
  }
  .pv-title {
    font-size: 21px;
  }
  .lyric-line {
    font-size: 15.5px;
    padding-top: 8px;
    padding-bottom: 8px;
  }
  .lyric-line.active {
    font-size: 22px;
    padding-top: 11px;
    padding-bottom: 11px;
  }
  .pv-bottom {
    height: 98px;
  }
  .pv-tool-row {
    display: none;
  }
}

.pv-link {
  color: inherit;
  text-decoration: none;
  border-radius: 4px;
  transition: color 0.13s var(--ease);
}
.pv-link:hover {
  color: #fff;
  text-decoration: underline;
  text-underline-offset: 4px;
  text-decoration-color: rgba(255, 255, 255, 0.45);
}
.pv-like-btn.liked {
  color: #ff6b84;
  border-color: rgba(255, 107, 132, 0.42);
  background: rgba(255, 77, 106, 0.14);
}
.pv-like-btn.liked:hover {
  background: rgba(255, 77, 106, 0.22);
  color: #ff8da0;
}
.pv-like-btn.liked :deep(svg) {
  color: #ff4d6a;
}
.pv-like-btn:disabled {
  cursor: default;
  opacity: 0.72;
}

.pv-menu-links {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.pv-menu-link {
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.78);
  background: rgba(255, 255, 255, 0.07);
  transition: background-color 0.12s var(--ease), color 0.12s var(--ease);
}
.pv-menu-link:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
}
.pv-menu-link:disabled {
  opacity: 0.4;
  cursor: default;
}
</style>