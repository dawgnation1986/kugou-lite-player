<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  ArrowLeft,
  Heart,
  Loader2,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-vue-next'
import CoverImage from '@/components/CoverImage.vue'
import LxIcon from '@/components/LxIcon.vue'
import { findActiveLine, parseLyrics, type LyricLine, type LyricWord } from '@/utils/lrc'
import { formatDuration } from '@/utils/format'
import { getAudioAnalyser, playModeLabel, usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'
import { useUserStore } from '@/stores/user'
import { readJSON, writeJSON } from '@/utils/storage'

const props = defineProps<{
  lyricsRaw: string
  lyricsState: 'idle' | 'loading' | 'ok' | 'none'
  lyricsMessage: string
}>()
const emit = defineEmits<{ (e: 'close'): void }>()

const player = usePlayerStore()
const ui = useUiStore()
const user = useUserStore()

type CameraMode = 'cinema' | 'orbit' | 'still'
type DensityMode = 'low' | 'mid' | 'high'
type PaletteKey = 'auto' | 'aurora' | 'ember' | 'violet'
interface SuperPrefs {
  camera: CameraMode
  density: DensityMode
  palette: PaletteKey
  showRack: boolean
}
interface Particle {
  x: number
  y: number
  z: number
  r: number
  seed: number
  layer: number
}
interface Palette {
  colors: [string, string, string]
}

const PREFS_KEY = 'kg.superImmersive.v1'
const FALLBACK_PALETTES: Array<[string, string, string]> = [
  ['#6fb9dd', '#e2b07a', '#9aa8ff'],
  ['#72c8bd', '#e4a16e', '#8aa9ee'],
  ['#8aa9e8', '#d99aa6', '#e6c695'],
  ['#7eb7ab', '#c9a4e0', '#e9b980'],
  ['#6fb3c7', '#e7a36f', '#a9b0f0'],
]
const PALETTE_PRESETS: Record<Exclude<PaletteKey, 'auto'>, { label: string; colors: [string, string, string] }> = {
  aurora: { label: '极光青', colors: ['#58d7c4', '#4da7f2', '#b9ffe8'] },
  ember: { label: '落日橙', colors: ['#ff9b63', '#ff5f7e', '#ffd38f'] },
  violet: { label: '紫夜', colors: ['#ac8bfa', '#ed7bc0', '#66b7ff'] },
}
const CAMERA_OPTIONS: Array<{ value: CameraMode; label: string; tip: string }> = [
  { value: 'cinema', label: '电影镜头', tip: '自动切换宽景、推进与侧移，每 15 秒换一次机位' },
  { value: 'orbit', label: '环绕', tip: '镜头匀速呼吸环绕，适合长时间挂在桌面' },
  { value: 'still', label: '静止', tip: '镜头不动，只保留鼠标视差与节拍呼吸' },
]
const DENSITY_OPTIONS: Array<{ value: DensityMode; label: string }> = [
  { value: 'low', label: '少量' },
  { value: 'mid', label: '适中' },
  { value: 'high', label: '星海' },
]
const PALETTE_OPTIONS: Array<{ value: PaletteKey; label: string }> = [
  { value: 'auto', label: '封面取色' },
  { value: 'aurora', label: '极光青' },
  { value: 'ember', label: '落日橙' },
  { value: 'violet', label: '紫夜' },
]
const QUALITY_FALLBACK: Record<string, string> = { '128': '标准音质', '320': '高品音质', flac: 'FLAC 无损', high: 'Hi-Res 无损' }

function loadPrefs(): SuperPrefs {
  const saved = readJSON<Partial<SuperPrefs>>(PREFS_KEY, {})
  return {
    camera: ['cinema', 'orbit', 'still'].includes(saved.camera as string) ? (saved.camera as CameraMode) : 'cinema',
    density: ['low', 'mid', 'high'].includes(saved.density as string) ? (saved.density as DensityMode) : 'mid',
    palette: ['auto', 'aurora', 'ember', 'violet'].includes(saved.palette as string) ? (saved.palette as PaletteKey) : 'auto',
    showRack: saved.showRack !== false,
  }
}

const prefs = reactive<SuperPrefs>(loadPrefs())
watch(prefs, () => writeJSON(PREFS_KEY, { ...prefs }), { deep: true })

const rootEl = ref<HTMLElement | null>(null)
const canvasEl = ref<HTMLCanvasElement | null>(null)
const consoleOpen = ref(false)
const uiVisible = ref(true)
const isFullscreen = ref(false)
const coverPalette = ref<Palette>({ colors: FALLBACK_PALETTES[0] })
const lyricTime = ref(0)
const likeBusy = ref(false)

const track = computed(() => player.currentTrack)
const queue = computed(() => player.queue)
const lines = computed<LyricLine[]>(() => (props.lyricsState === 'ok' ? parseLyrics(props.lyricsRaw || '') : []))
const activeIndex = computed(() => findActiveLine(lines.value, lyricTime.value))
const currentLineIndex = computed(() => {
  if (!lines.value.length) return -1
  return activeIndex.value >= 0 ? activeIndex.value : 0
})
const currentLine = computed<LyricLine | null>(() => {
  const i = currentLineIndex.value
  return i >= 0 ? lines.value[i] || null : null
})
const prevLine = computed<LyricLine | null>(() => {
  const i = currentLineIndex.value
  return i > 0 ? lines.value[i - 1] || null : null
})
const nextLine = computed<LyricLine | null>(() => {
  const i = currentLineIndex.value
  return i >= 0 && i + 1 < lines.value.length ? lines.value[i + 1] || null : null
})
const currentKey = computed(() => `${currentLineIndex.value}:${currentLine.value?.time ?? 0}`)
const prevKey = computed(() => `${currentLineIndex.value - 1}:${prevLine.value?.time ?? 0}`)
const nextKey = computed(() => `${currentLineIndex.value + 1}:${nextLine.value?.time ?? 0}`)
const lineLengthClass = computed(() => {
  const n = (currentLine.value?.text || '').length
  if (n > 30) return 'is-xlong'
  if (n > 19) return 'is-long'
  return ''
})
const isIntro = computed(() => activeIndex.value < 0 && lines.value.length > 0)

const qualityText = computed(() => {
  if (track.value && player.qualityLabel) return player.qualityLabel
  return QUALITY_FALLBACK[ui.settings.quality] || '标准音质'
})
const modeIcon = computed(() => {
  if (player.mode === 'repeat') return 'list-loop'
  if (player.mode === 'repeat-one') return 'single-loop'
  if (player.mode === 'shuffle') return 'list-random'
  return 'list-order'
})
const cameraTip = computed(() => CAMERA_OPTIONS.find((x) => x.value === prefs.camera)?.tip || '')
const activePalette = computed<Palette>(() => {
  if (prefs.palette === 'auto') return coverPalette.value
  return { colors: PALETTE_PRESETS[prefs.palette].colors }
})
const progressPct = computed(() => {
  if (!player.duration || player.duration <= 0) return 0
  return Math.min(100, Math.max(0, (player.currentTime / player.duration) * 100))
})
const progressValue = computed(() => Math.min(player.currentTime, player.duration || 0))
const bgCover = computed(() => {
  const src = track.value?.cover
  if (!src) return ''
  return `url("${String(src).replace(/"/g, '%22')}")`
})

/* ---------- 歌单架 ---------- */
const rackEl = ref<HTMLElement | null>(null)
const dragPx = ref(0)
const dragging = ref(false)
let dragStartX = 0
let dragged = false
let activePointer: number | null = null
let rackCaptured = false

const rackItems = computed(() => {
  const len = queue.value.length
  if (!len) return []
  const cur = Math.max(0, player.currentIndex)
  const out: Array<{ index: number; offset: number; track: (typeof queue.value)[number] }> = []
  const span = 4
  for (let offset = -span; offset <= span; offset += 1) {
    const index = cur + offset
    if (index < 0 || index >= len) continue
    out.push({ index, offset, track: queue.value[index] })
  }
  return out
})

function rackStyle(offset: number, index: number) {
  const eff = offset + dragPx.value / 150
  const abs = Math.abs(eff)
  const scale = Math.max(0.62, 1 - abs * 0.075)
  const opacity = Math.max(0, 1 - Math.max(0, abs - 1) * 0.34)
  return {
    transform: `translateX(calc(${eff} * var(--si-rack-step))) translateZ(calc(${-abs} * 72px)) rotateY(calc(${-eff} * 27deg)) scale(${scale})`,
    opacity: opacity.toFixed(3),
    zIndex: String(100 - Math.round(Math.abs(offset) * 8) - (index >= 0 ? 0 : 0)),
  }
}

function onRackPointerDown(e: PointerEvent) {
  if (queue.value.length < 2) return
  if (e.button !== 0 && e.pointerType === 'mouse') return
  dragging.value = true
  dragged = false
  dragStartX = e.clientX
  dragPx.value = 0
  activePointer = e.pointerId
  rackCaptured = false
  holdUI(true)
}

function onRackPointerMove(e: PointerEvent) {
  if (!dragging.value || activePointer !== e.pointerId) return
  dragPx.value = e.clientX - dragStartX
  if (Math.abs(dragPx.value) > 8) {
    dragged = true
    // 不在 pointerdown 就 setPointerCapture：否则 Chromium 会把随后的 click 重定向到歌单架容器，
    // 导致普通点击封面完全切不了歌。只有真正拖动超过 8px 后才捕获指针。
    if (!rackCaptured) {
      rackCaptured = true
      try {
        rackEl.value?.setPointerCapture(e.pointerId)
      } catch {}
    }
  }
}

function onRackPointerUp(e: PointerEvent) {
  if (!dragging.value || activePointer !== e.pointerId) return
  dragging.value = false
  activePointer = null
  if (rackCaptured) {
    rackCaptured = false
    try {
      rackEl.value?.releasePointerCapture(e.pointerId)
    } catch {}
  }
  const shift = Math.round(-dragPx.value / 150)
  dragPx.value = 0
  holdUI(false)
  if (dragged && shift) {
    const idx = Math.min(Math.max(player.currentIndex + shift, 0), queue.value.length - 1)
    if (idx !== player.currentIndex) player.playAt(idx, { autoplay: true })
  }
  window.setTimeout(() => {
    dragged = false
  }, 60)
}

function onRackClick(e: Event, index: number) {
  if (dragged) {
    e.preventDefault()
    return
  }
  if (index === player.currentIndex) {
    player.togglePlay()
  } else {
    player.playAt(index, { autoplay: true })
  }
  poke()
}

function onRackWheel(e: WheelEvent) {
  if (queue.value.length < 2) return
  e.preventDefault()
  const dir = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX
  if (Math.abs(dir) < 4) return
  const now = performance.now()
  if (now - lastWheelAt < 220) return
  lastWheelAt = now
  if (dir > 0 && player.currentIndex < queue.value.length - 1) player.playAt(player.currentIndex + 1, { autoplay: true })
  else if (dir < 0 && player.currentIndex > 0) player.playAt(player.currentIndex - 1, { autoplay: true })
}
let lastWheelAt = 0

/* ---------- 歌词 ---------- */
function wordPct(w: LyricWord): number {
  const t = lyricTime.value
  const dur = Math.max(w.d, 0.05)
  if (t >= w.t + dur) return 100
  if (t <= w.t) return 0
  return Math.round(((t - w.t) / dur) * 100)
}

/* ---------- 播放控制 ---------- */
function requestClose() {
  emit('close')
}

function closeConsole() {
  consoleOpen.value = false
  poke()
}

function toggleConsole() {
  consoleOpen.value = !consoleOpen.value
  if (consoleOpen.value) {
    uiVisible.value = true
    if (hideTimer) window.clearTimeout(hideTimer)
    hideTimer = 0
  } else {
    poke()
  }
}

function onSeek(e: Event) {
  const v = Number((e.target as HTMLInputElement).value)
  if (Number.isFinite(v)) player.seek(v)
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) {
      // Electron 的 fullscreenchange 可能晚于 exitFullscreen 1 秒以上才到，
      // 必须立刻清掉 autoFullscreen，否则延迟事件会把整个超级沉浸误关掉。
      const wasAuto = autoFullscreen
      autoFullscreen = false
      ignoreFsChange = true
      try {
        await document.exitFullscreen()
      } catch {
        autoFullscreen = wasAuto
      }
    } else if (rootEl.value) {
      await rootEl.value.requestFullscreen()
      autoFullscreen = true
    }
  } catch {
    // Electron / 浏览器可能拒绝全屏，不影响页面内沉浸
  } finally {
    window.setTimeout(() => {
      ignoreFsChange = false
    }, 400)
  }
}

function onFsChange() {
  isFullscreen.value = Boolean(document.fullscreenElement)
  if (!document.fullscreenElement && autoFullscreen) {
    autoFullscreen = false
    if (ignoreFsChange) return
    requestClose()
  }
}

async function onLike() {
  const t = track.value
  if (!t || likeBusy.value) return
  if (t.source === 'local') {
    ui.toast('本地歌曲不支持同步到酷狗红心', 'info', 2000)
    return
  }
  if (!user.loggedIn) {
    ui.toast('请先登录酷狗账号，再喜欢歌曲', 'info')
    return
  }
  likeBusy.value = true
  const wasLiked = user.isLiked(t)
  const r = await user.toggleLike(t)
  likeBusy.value = false
  if (r.ok) ui.toast(r.liked ? `已喜欢「${t.name}」` : `已取消喜欢「${t.name}」`, 'success', 1700)
  else if (r.message && r.message !== 'NOT_LOGGED_IN') ui.toast(r.message, 'error', 3000)
  if (wasLiked === r.liked && r.ok) poke()
}

/* ---------- 界面显隐 ---------- */
let hideTimer = 0
let holdCount = 0
function poke() {
  uiVisible.value = true
  if (hideTimer) window.clearTimeout(hideTimer)
  hideTimer = 0
  if (consoleOpen.value || holdCount > 0 || dragging.value) return
  hideTimer = window.setTimeout(() => {
    if (!consoleOpen.value && holdCount === 0 && !dragging.value) uiVisible.value = false
  }, 3800)
}
function holdUI(hold: boolean) {
  if (hold) {
    holdCount += 1
    poke()
  } else {
    holdCount = Math.max(0, holdCount - 1)
    poke()
  }
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopImmediatePropagation()
    if (consoleOpen.value) {
      closeConsole()
    } else {
      requestClose()
    }
    return
  }
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
  const mod = e.ctrlKey || e.metaKey || e.altKey
  if (mod) return
  if (e.code === 'KeyC') {
    e.preventDefault()
    e.stopImmediatePropagation()
    toggleConsole()
    return
  }
  if (e.code === 'KeyF') {
    e.preventDefault()
    e.stopImmediatePropagation()
    toggleFullscreen()
    return
  }
  if (e.code === 'ArrowRight') {
    e.preventDefault()
    e.stopImmediatePropagation()
    player.next()
    return
  }
  if (e.code === 'ArrowLeft') {
    e.preventDefault()
    e.stopImmediatePropagation()
    player.prev()
    return
  }
  if (e.code === 'Escape') return
}

/* ---------- 色彩 ---------- */
function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const num = parseInt(full, 16)
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}
function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  let h = 0
  let s = 0
  const l = (max + min) / 2
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h /= 6
  }
  return [h * 360, s * 100, l * 100]
}
function hslToHex(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360
  s = clamp(s, 0, 100) / 100
  l = clamp(l, 0, 100) / 100
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  const seg = Math.floor(h / 60) % 6
  let r = 0
  let g = 0
  let b = 0
  if (seg === 0) [r, g, b] = [c, x, 0]
  else if (seg === 1) [r, g, b] = [x, c, 0]
  else if (seg === 2) [r, g, b] = [0, c, x]
  else if (seg === 3) [r, g, b] = [0, x, c]
  else if (seg === 4) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const toHex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}
function hashHue(text: string): number {
  let h = 0
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) % 360
  return h
}
function paletteFromHue(hue: number): Palette {
  const h = ((hue % 360) + 360) % 360
  return {
    colors: [
      hslToHex(h, 62, 64),
      hslToHex(h + 44, 58, 64),
      hslToHex(h + 318, 50, 73),
    ],
  }
}
function applyPalette(): void {
  const el = rootEl.value
  if (!el) return
  const [a, b, c] = activePalette.value.colors
  el.style.setProperty('--si-a', a)
  el.style.setProperty('--si-b', b)
  el.style.setProperty('--si-c', c)
  const [ar, ag, ab] = hexToRgb(a)
  const [br, bg, bb] = hexToRgb(b)
  const [cr, cg, cb] = hexToRgb(c)
  el.style.setProperty('--si-a-rgb', `${ar}, ${ag}, ${ab}`)
  el.style.setProperty('--si-b-rgb', `${br}, ${bg}, ${bb}`)
  el.style.setProperty('--si-c-rgb', `${cr}, ${cg}, ${cb}`)
}
const paletteRgb = computed(() => activePalette.value.colors.map(hexToRgb))

let paletteToken = 0
function extractPalette(src: string | undefined) {
  const token = ++paletteToken
  const fallback = FALLBACK_PALETTES[hashHue(`${track.value?.hash || ''}${track.value?.name || ''}`) % FALLBACK_PALETTES.length]
  if (!src) {
    coverPalette.value = { colors: fallback }
    return
  }
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.referrerPolicy = 'no-referrer'
  img.onload = () => {
    if (token !== paletteToken) return
    try {
      const c = document.createElement('canvas')
      const size = 32
      c.width = size
      c.height = size
      const g = c.getContext('2d', { willReadFrequently: true })
      if (!g) throw new Error('no ctx')
      g.drawImage(img, 0, 0, size, size)
      const data = g.getImageData(0, 0, size, size).data
      const bins = Array.from({ length: 24 }, () => ({ w: 0, r: 0, g: 0, b: 0 }))
      for (let i = 0; i < data.length; i += 16) {
        const r = data[i]
        const gg = data[i + 1]
        const b = data[i + 2]
        const a = data[i + 3]
        if (a < 180) continue
        const [h, s, l] = rgbToHsl(r, gg, b)
        if (s < 14 || l < 8 || l > 92) continue
        const weight = s * 0.7 + (1 - Math.abs(l - 52) / 50) * 30
        const bin = bins[Math.floor(h / 15) % 24]
        bin.w += weight
        bin.r += r * weight
        bin.g += gg * weight
        bin.b += b * weight
      }
      let best = bins[0]
      for (const bin of bins) if (bin.w > best.w) best = bin
      if (best.w <= 0) {
        coverPalette.value = { colors: fallback }
        return
      }
      const [h, s] = rgbToHsl(best.r / best.w, best.g / best.w, best.b / best.w)
      coverPalette.value = paletteFromHue(h + (s > 35 ? 0 : 18))
    } catch {
      coverPalette.value = { colors: fallback }
    }
  }
  img.onerror = () => {
    if (token === paletteToken) coverPalette.value = { colors: fallback }
  }
  img.src = src
}

watch(activePalette, applyPalette, { deep: true })
watch(
  () => [track.value?.hash, track.value?.cover] as const,
  ([, cover]) => extractPalette(cover as string | undefined),
  { immediate: true }
)

/* ---------- 音频频谱 / 画布 / 镜头 ---------- */
const audio = { analyser: null as AnalyserNode | null, data: null as Uint8Array | null, bass: 0, energy: 0, hi: 0, silentFrames: 0 }
const mouseTarget = { x: 0, y: 0 }
const mouseSmooth = { x: 0, y: 0 }
let cam = { x: 0, y: 0, zoom: 1, rx: 0, ry: 0 }
let cw = 0
let ch = 0
let dpr = 1
let particles: Particle[] = []
let raf = 0
let lastFrame = 0
let clockBase = 0
let clockPerf = 0
let lyricClockAccum = 0
let autoFullscreen = false
let ignoreFsChange = false
let resizeObs: ResizeObserver | null = null

watch(
  () => player.currentTime,
  (t) => {
    clockBase = Number(t) || 0
    clockPerf = performance.now()
    lyricTime.value = clockBase
  },
  { immediate: true }
)

function effectiveTime(): number {
  if (!player.playing) return clockBase
  return clockBase + Math.max(0, (performance.now() - clockPerf) / 1000)
}

function setupAudio() {
  try {
    audio.analyser = getAudioAnalyser()
    if (audio.analyser) audio.data = new Uint8Array(audio.analyser.frequencyBinCount)
  } catch {
    audio.analyser = null
    audio.data = null
  }
}

function particleCount(): number {
  const base = prefs.density === 'low' ? 120 : prefs.density === 'high' ? 360 : 230
  const areaFactor = Math.min(1, Math.max(0.62, (window.innerWidth * window.innerHeight) / (1920 * 1080)))
  return Math.round(base * (prefs.density === 'high' ? 1 : Math.max(0.76, areaFactor)))
}

function makeParticles() {
  const count = particleCount()
  particles = Array.from({ length: count }, (_, i) => ({
    x: (Math.random() * 2 - 1) * 1.6,
    y: (Math.random() * 2 - 1) * 1.22,
    z: 0.05 + Math.random() * 1.95,
    r: 0.72 + Math.pow(Math.random(), 1.55) * 2.9,
    seed: Math.random() * 100 + i * 0.37,
    layer: Math.random(),
  }))
}
watch(() => prefs.density, makeParticles)

function resizeCanvas() {
  const el = canvasEl.value
  if (!el) return
  cw = Math.max(1, el.clientWidth)
  ch = Math.max(1, el.clientHeight)
  dpr = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1))
  el.width = Math.round(cw * dpr)
  el.height = Math.round(ch * dpr)
  const ctx = el.getContext('2d')
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
}

function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function cameraTarget(t: number, bass: number) {
  const mouseX = mouseSmooth.x
  const mouseY = mouseSmooth.y
  if (prefs.camera === 'still') {
    return {
      x: mouseX * 0.055,
      y: mouseY * 0.045,
      zoom: 1 + bass * 0.018,
      rx: mouseY * 2.4,
      ry: mouseX * 3.2,
    }
  }
  if (prefs.camera === 'orbit') {
    return {
      x: Math.sin(t * 0.23) * 0.075 + mouseX * 0.04,
      y: Math.cos(t * 0.17) * 0.045 + mouseY * 0.032,
      zoom: 1.035 + Math.sin(t * 0.19) * 0.022 + bass * 0.032,
      rx: Math.cos(t * 0.2) * 1.9 + mouseY * 2.2,
      ry: Math.sin(t * 0.24) * 4.6 + mouseX * 3.2,
    }
  }
  const period = 15
  const shots = [
    { x: 0, y: 0, zoom: 1.0, rx: 0, ry: 0 },
    { x: 0.075, y: -0.035, zoom: 1.09, rx: 4.6, ry: -3.8 },
    { x: -0.085, y: 0.045, zoom: 1.045, rx: -3.6, ry: 5.2 },
    { x: 0.03, y: 0.02, zoom: 1.13, rx: 1.8, ry: 2.2 },
  ]
  const idx = Math.floor(t / period) % shots.length
  const phase = (t % period) / period
  const next = shots[(idx + 1) % shots.length]
  const cur = shots[idx]
  const mix = smoothstep(0.86, 1, phase)
  const blend = (a: number, b: number) => a + (b - a) * mix
  return {
    x: blend(cur.x, next.x) + mouseX * 0.045,
    y: blend(cur.y, next.y) + mouseY * 0.035,
    zoom: blend(cur.zoom, next.zoom) + bass * 0.032,
    rx: blend(cur.rx, next.rx) + mouseY * 2.4,
    ry: blend(cur.ry, next.ry) + mouseX * 3.6,
  }
}

function updateAudio(t: number, dt: number) {
  let rawBass = 0
  let rawHi = 0
  if (audio.analyser && audio.data) {
    try {
      audio.analyser.getByteFrequencyData(audio.data as any)
      if (player.playing) {
        const n = audio.data.length
        let bs = 0
        const bassEnd = Math.min(n - 1, 14)
        for (let i = 1; i <= bassEnd; i += 1) bs += audio.data[i]
        bs /= Math.max(1, bassEnd) * 255
        const hiStart = Math.min(n - 1, 22)
        const hiEnd = Math.min(n - 1, Math.max(hiStart + 8, Math.floor(n * 0.55)))
        for (let i = hiStart; i <= hiEnd; i += 1) rawHi += audio.data[i]
        rawHi /= Math.max(1, hiEnd - hiStart + 1) * 255
        if (bs < 0.012) audio.silentFrames += 1
        else audio.silentFrames = 0
        if (audio.silentFrames < 50) rawBass = bs
        else {
          const p = (t * 1.72) % 1
          rawBass = 0.18 + Math.pow(1 - p, 5) * 0.62
        }
      }
    } catch {
      audio.analyser = null
    }
  }
  if ((!audio.analyser || audio.silentFrames >= 50) && player.playing) {
    const p = (t * 1.72) % 1
    const wave = 0.5 + 0.5 * Math.sin(t * 1.4)
    rawBass = 0.16 + Math.pow(1 - p, 5) * 0.62 + wave * 0.08
    rawHi = 0.12 + 0.08 * Math.sin(t * 3.7 + 1.2)
  }
  rawBass = clamp(rawBass, 0, 1)
  rawHi = clamp(rawHi, 0, 1)
  const lerp = Math.min(1, dt * (rawBass > audio.bass ? 13 : 3.6))
  audio.bass += (rawBass - audio.bass) * lerp
  audio.hi += (rawHi - audio.hi) * Math.min(1, dt * 6)
  const targetEnergy = player.playing ? clamp(0.16 + audio.bass * 0.62 + audio.hi * 0.22, 0, 1) : 0.06
  audio.energy += (targetEnergy - audio.energy) * Math.min(1, dt * 3.2)
}

function drawParticles(t: number) {
  const el = canvasEl.value
  const ctx = el?.getContext('2d')
  if (!ctx) return
  const cols = paletteRgb.value
  ctx.clearRect(0, 0, cw, ch)
  ctx.globalCompositeOperation = 'lighter'
  const cx = cw * 0.5
  const cy = ch * 0.5
  const audioE = audio.energy
  const bass = audio.bass
  const zoom = 1 + (cam.zoom - 1) * 0.55

  // 两条极淡的轨道弧，给舞台一点空间层次
  ctx.lineWidth = 1
  for (let k = 0; k < 2; k += 1) {
    const rx = cw * (0.36 + k * 0.085)
    const ry = ch * (0.235 + k * 0.075)
    ctx.strokeStyle = `rgba(${cols[k % 2].join(',')}, ${0.055 - k * 0.015})`
    ctx.beginPath()
    ctx.ellipse(cx, cy + ch * 0.015, rx, ry, -0.16 + cam.x * 0.4 + k * 0.08, 0.08 * Math.PI, 1.76 * Math.PI)
    ctx.stroke()
  }

  const fieldRot = t * 0.011 + cam.x * 0.55
  const cs = Math.cos(fieldRot)
  const sn = Math.sin(fieldRot)
  for (let i = 0; i < particles.length; i += 1) {
    const p = particles[i]
    const x0 = p.x * cs - p.y * sn
    const y0 = p.x * sn + p.y * cs
    const persp = 1.55 / (p.z + 0.55)
    const sx = cx + (x0 - cam.x * 0.92 + mouseSmooth.x * 0.12 * (p.z + 0.3)) * cw * 0.36 * persp * zoom
    const sy = cy + (y0 - cam.y * 0.95 + mouseSmooth.y * 0.1 * (p.z + 0.3)) * ch * 0.38 * persp * zoom
    if (sx < -60 || sx > cw + 60 || sy < -60 || sy > ch + 60) continue
    const twinkle = 0.62 + 0.38 * Math.sin(t * (0.55 + (p.seed % 3) * 0.17) + p.seed)
    const depthFade = clamp(1.15 - p.z * 0.4, 0.25, 1)
    const alpha = clamp((0.17 + depthFade * 0.5) * twinkle * (0.72 + audioE * 0.85), 0.03, 0.95)
    const radius = Math.max(0.45, p.r * persp * (0.92 + bass * 0.72))
    const color = cols[p.seed % 3 === 0 ? 0 : p.seed % 3 === 1 ? 1 : 2]
    const rgb = `${color[0]}, ${color[1]}, ${color[2]}`

    if (p.layer > 0.935) {
      // 少量前景光斑，带一点体积雾感
      const bloom = radius * (p.layer > 0.97 ? 9 : 6)
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, bloom)
      g.addColorStop(0, `rgba(${rgb}, ${Math.min(1, alpha * 0.58)})`)
      g.addColorStop(0.25, `rgba(${rgb}, ${alpha * 0.24})`)
      g.addColorStop(1, `rgba(${rgb}, 0)`)
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(sx, sy, bloom, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.fillStyle = `rgba(${rgb}, ${alpha})`
    ctx.beginPath()
    ctx.arc(sx, sy, radius, 0, Math.PI * 2)
    ctx.fill()

    if (p.layer > 0.985 && audio.hi > 0.14) {
      ctx.strokeStyle = `rgba(${rgb}, ${(audio.hi * 0.22).toFixed(3)})`
      ctx.lineWidth = 0.8
      ctx.beginPath()
      ctx.arc(sx, sy, radius * 4.2, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
  // 围绕歌词舞台的细碎星环：带前后景深，随节拍轻微呼吸
  const ringCount = prefs.density === 'low' ? 42 : prefs.density === 'high' ? 110 : 72
  const ringTilt = -0.2 + cam.x * 0.18 + mouseSmooth.x * 0.035
  const tiltCos = Math.cos(ringTilt)
  const tiltSin = Math.sin(ringTilt)
  for (let i = 0; i < ringCount; i += 1) {
    const seed = i * 7.31 + 2.4
    const ang = (i / ringCount) * Math.PI * 2 + t * (0.032 + (i % 4) * 0.0065) + seed * 0.05
    const depth = Math.sin(ang)
    const zc = 0.5 + depth * 0.5
    const radius = cw * (0.335 + 0.055 * Math.sin(seed * 1.3 + t * 0.045) + 0.014 * Math.sin(ang * 3 + seed))
    const px = Math.cos(ang) * radius
    const py = Math.sin(ang) * radius * 0.295
    const rx = px * tiltCos - py * tiltSin
    const ry = px * tiltSin + py * tiltCos
    const sx = cx + rx - cam.x * 34 + mouseSmooth.x * 22 * (0.4 + zc)
    const sy = cy + ry + ch * 0.004 - cam.y * 26 + mouseSmooth.y * 14 * (0.4 + zc)
    if (sx < -30 || sx > cw + 30 || sy < -30 || sy > ch + 30) continue
    const tw = 0.72 + 0.28 * Math.sin(t * (0.9 + (i % 5) * 0.14) + seed)
    const alpha = clamp((0.14 + zc * 0.42) * tw * (0.72 + audioE * 0.62), 0.02, 0.92)
    const rad = Math.max(0.45, (0.72 + zc * 1.8) * (0.85 + bass * 0.45) * (i % 7 === 0 ? 1.35 : 1))
    const color = cols[i % 3 === 0 ? 0 : i % 3 === 1 ? 1 : 2]
    const rgb = `${color[0]}, ${color[1]}, ${color[2]}`
    if (i % 8 === 0) {
      const bloom = rad * 8
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, bloom)
      g.addColorStop(0, `rgba(${rgb}, ${alpha * 0.5})`)
      g.addColorStop(0.3, `rgba(${rgb}, ${alpha * 0.17})`)
      g.addColorStop(1, `rgba(${rgb}, 0)`)
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(sx, sy, bloom, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = `rgba(${rgb}, ${alpha})`
    ctx.beginPath()
    ctx.arc(sx, sy, rad, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.globalCompositeOperation = 'source-over'
}

function updateFrame(now: number) {
  raf = requestAnimationFrame(updateFrame)
  const t = now / 1000
  const dt = Math.min(0.05, lastFrame ? (now - lastFrame) / 1000 : 0.016)
  lastFrame = now

  if (dt <= 0) return
  mouseSmooth.x += (mouseTarget.x - mouseSmooth.x) * Math.min(1, dt * 3.6)
  mouseSmooth.y += (mouseTarget.y - mouseSmooth.y) * Math.min(1, dt * 3.6)

  updateAudio(t, dt)
  const target = cameraTarget(t, audio.bass)
  const camLerp = Math.min(1, dt * 2.3)
  cam.x += (target.x - cam.x) * camLerp
  cam.y += (target.y - cam.y) * camLerp
  cam.zoom += (target.zoom - cam.zoom) * camLerp
  cam.rx += (target.rx - cam.rx) * camLerp
  cam.ry += (target.ry - cam.ry) * camLerp

  const el = rootEl.value
  if (el) {
    el.style.setProperty('--si-cam-x', cam.x.toFixed(4))
    el.style.setProperty('--si-cam-y', cam.y.toFixed(4))
    el.style.setProperty('--si-cam-zm', (cam.zoom - 1).toFixed(4))
    el.style.setProperty('--si-cam-rx', cam.rx.toFixed(3))
    el.style.setProperty('--si-cam-ry', cam.ry.toFixed(3))
    el.style.setProperty('--si-mouse-x', mouseSmooth.x.toFixed(4))
    el.style.setProperty('--si-mouse-y', mouseSmooth.y.toFixed(4))
    el.style.setProperty('--si-bass', audio.bass.toFixed(4))
    el.style.setProperty('--si-energy', audio.energy.toFixed(4))
    el.style.setProperty('--si-hi', audio.hi.toFixed(4))
  }

  drawParticles(t)

  lyricClockAccum += dt
  if (lyricClockAccum >= 0.075) {
    lyricClockAccum = 0
    lyricTime.value = effectiveTime()
  }
}

function onPointerMove(e: PointerEvent) {
  mouseTarget.x = clamp((e.clientX / Math.max(1, window.innerWidth)) * 2 - 1, -1, 1)
  mouseTarget.y = clamp((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1, -1, 1)
  poke()
}

function onVisibility() {
  if (!document.hidden) lastFrame = 0
}

function handleMounted() {
  document.body.style.overflow = 'hidden'
  applyPalette()
  extractPalette(track.value?.cover)
  makeParticles()
  setupAudio()
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('resize', resizeCanvas)
  document.addEventListener('fullscreenchange', onFsChange)
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  nextTick(() => {
    resizeCanvas()
    if ('ResizeObserver' in window && canvasEl.value) {
      resizeObs = new ResizeObserver(resizeCanvas)
      resizeObs.observe(canvasEl.value)
    }
    const el = rootEl.value
    if (el && !document.fullscreenElement) {
      el.requestFullscreen?.()
        .then(() => {
          autoFullscreen = true
          isFullscreen.value = true
        })
        .catch(() => {})
    } else {
      isFullscreen.value = Boolean(document.fullscreenElement)
    }
    raf = requestAnimationFrame(updateFrame)
    poke()
  })
}

onMounted(handleMounted)

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  if (hideTimer) window.clearTimeout(hideTimer)
  document.body.style.overflow = ''
  window.removeEventListener('keydown', onKey, true)
  window.removeEventListener('resize', resizeCanvas)
  document.removeEventListener('fullscreenchange', onFsChange)
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('pointermove', onPointerMove)
  resizeObs?.disconnect()
  resizeObs = null
  if (rootEl.value && document.fullscreenElement === rootEl.value) document.exitFullscreen().catch(() => {})
})
</script>

<template>
  <div
    ref="rootEl"
    class="si-root"
    :class="{ 'ui-hidden': !uiVisible, 'is-console-open': consoleOpen, 'is-dragging': dragging }"
    role="dialog"
    aria-label="超级沉浸模式"
  >
    <!-- 氛围：封面取色光雾 + 超大模糊封面 -->
    <div class="si-ambient" aria-hidden="true">
      <div class="si-blob si-blob-a"></div>
      <div class="si-blob si-blob-b"></div>
      <div class="si-blob si-blob-c"></div>
      <div class="si-cover-aura" :style="bgCover ? { backgroundImage: bgCover } : {}"></div>
    </div>

    <canvas ref="canvasEl" class="si-particles" aria-hidden="true"></canvas>
    <div class="si-vignette" aria-hidden="true"></div>
    <div class="si-grain" aria-hidden="true"></div>

    <!-- 3D 舞台 -->
    <div class="si-world">
      <div class="si-disc" :class="{ spinning: player.playing }" aria-hidden="true">
        <div class="si-disc-aura"></div>
        <div class="si-disc-rotor">
          <CoverImage :src="track?.cover" :alt="track?.name || ''" rounded="full" :icon-size="24" />
        </div>
        <div class="si-disc-groove"></div>
        <div class="si-disc-shine"></div>
      </div>

      <section class="si-stage" aria-live="polite">
        <div class="si-kicker">
          <span class="si-kicker-dot" :class="{ on: player.playing }"></span>
          <span>{{ player.playing ? 'NOW PLAYING' : 'PAUSED' }}</span>
          <span class="si-kicker-sep">/</span>
          <span>{{ qualityText }}</span>
          <span v-if="player.trial" class="si-kicker-trial">试听片段</span>
        </div>

        <div class="si-lyric-stage">
          <div class="si-adj-slot is-prev">
            <Transition name="si-adj">
              <p v-if="prevLine && !isIntro" :key="prevKey" class="si-line-adj si-prev">{{ prevLine.text }}</p>
            </Transition>
          </div>

          <div class="si-current-slot">
            <Transition name="si-lyric">
              <div v-if="currentLine" :key="currentKey" class="si-current" :class="lineLengthClass">
                <div class="si-current-echo" aria-hidden="true">{{ currentLine.text }}</div>
                <div class="si-current-text">
                  <template v-if="currentLine.words.length">
                    <span
                      v-for="(w, wi) in currentLine.words"
                      :key="`${currentKey}-${wi}`"
                      class="si-word"
                      :style="{ '--wp': `${wordPct(w)}%` }"
                    >{{ w.text }}</span>
                  </template>
                  <template v-else>{{ currentLine.text }}</template>
                </div>
              </div>
              <div v-else :key="`empty-${lyricsState}`" class="si-current is-empty">
                <template v-if="lyricsState === 'loading'">歌词加载中…</template>
                <template v-else-if="lyricsState === 'none'">让音乐自己说话</template>
                <template v-else>准备进入音乐现场</template>
              </div>
            </Transition>
          </div>

          <div class="si-adj-slot is-next">
            <Transition name="si-adj">
              <p v-if="nextLine" :key="nextKey" class="si-line-adj si-next">{{ nextLine.text }}</p>
            </Transition>
            <p v-if="!nextLine && lyricsState === 'none' && lyricsMessage" class="si-lyric-message">{{ lyricsMessage }}</p>
          </div>
        </div>

        <div class="si-song-meta">
          <span class="si-song-title">{{ track?.name }}</span>
          <span class="si-song-dot">·</span>
          <span class="si-song-artist">{{ track?.artist }}</span>
          <span v-if="track?.album" class="si-song-album">「{{ track.album }}」</span>
        </div>
      </section>
    </div>

    <!-- 顶栏 -->
    <header class="si-top si-chrome" @pointerenter="holdUI(true)" @pointerleave="holdUI(false)">
      <button class="si-pill si-exit" type="button" title="返回普通播放页 (Esc)" @click="requestClose">
        <ArrowLeft :size="15" />
        退出超级沉浸
      </button>
      <div class="si-brand">
        <Sparkles :size="13" />
        <span>SUPER IMMERSIVE</span>
        <em>概念播放器</em>
      </div>
      <div class="si-top-actions">
        <button
          class="si-round"
          :class="{ active: consoleOpen }"
          type="button"
          title="视觉控制台 (C)"
          @click="toggleConsole"
        >
          <SlidersHorizontal :size="17" />
        </button>
        <button
          class="si-round"
          type="button"
          :title="isFullscreen ? '退出全屏 (F)' : '进入全屏 (F)'"
          @click="toggleFullscreen"
        >
          <component :is="isFullscreen ? Minimize2 : Maximize2" :size="17" />
        </button>
      </div>
    </header>

    <!-- 视觉控制台 -->
    <Transition name="si-panel">
      <aside
        v-if="consoleOpen"
        class="si-console si-chrome"
        aria-label="视觉控制台"
        @pointerenter="holdUI(true)"
        @pointerleave="holdUI(false)"
      >
        <header class="si-console-head">
          <div>
            <span class="si-console-kicker">VISUAL CONSOLE</span>
            <h3>超级沉浸控制台</h3>
          </div>
          <button class="si-round sm" type="button" title="关闭控制台" @click="closeConsole">
            <X :size="15" />
          </button>
        </header>

        <section class="si-console-sec">
          <div class="si-console-label">镜头运动</div>
          <div class="si-seg">
            <button
              v-for="opt in CAMERA_OPTIONS"
              :key="opt.value"
              type="button"
              :class="{ active: prefs.camera === opt.value }"
              @click="prefs.camera = opt.value"
            >
              {{ opt.label }}
            </button>
          </div>
          <p class="si-console-tip">{{ cameraTip }}</p>
        </section>

        <section class="si-console-sec">
          <div class="si-console-label">粒子浓度</div>
          <div class="si-seg">
            <button
              v-for="opt in DENSITY_OPTIONS"
              :key="opt.value"
              type="button"
              :class="{ active: prefs.density === opt.value }"
              @click="prefs.density = opt.value"
            >
              {{ opt.label }}
            </button>
          </div>
        </section>

        <section class="si-console-sec">
          <div class="si-console-label">色彩氛围</div>
          <div class="si-swatches">
            <button
              v-for="opt in PALETTE_OPTIONS"
              :key="opt.value"
              type="button"
              class="si-swatch"
              :class="{ active: prefs.palette === opt.value }"
              @click="prefs.palette = opt.value"
            >
              <span
                class="si-swatch-dot"
                :class="`is-${opt.value}`"
              ></span>
              <span>{{ opt.label }}</span>
            </button>
          </div>
        </section>

        <section class="si-console-sec si-console-toggle-row">
          <div>
            <div class="si-console-label">3D 歌单架</div>
            <p class="si-console-tip">底部专辑架，拖动或滚轮浏览，点击切歌</p>
          </div>
          <button
            type="button"
            class="si-switch"
            :class="{ on: prefs.showRack }"
            role="switch"
            :aria-checked="prefs.showRack"
            @click="prefs.showRack = !prefs.showRack"
          >
            <span></span>
          </button>
        </section>

        <footer class="si-console-foot">
          <span><kbd>C</kbd> 控制台</span>
          <span><kbd>F</kbd> 全屏</span>
          <span><kbd>Esc</kbd> 退出</span>
        </footer>
      </aside>
    </Transition>

    <!-- 3D 歌单架 -->
    <div
      v-if="prefs.showRack && queue.length"
      class="si-rack-wrap si-chrome"
      @pointerenter="holdUI(true)"
      @pointerleave="holdUI(false)"
    >
      <div
        ref="rackEl"
        class="si-rack"
        @pointerdown="onRackPointerDown"
        @pointermove="onRackPointerMove"
        @pointerup="onRackPointerUp"
        @pointercancel="onRackPointerUp"
        @wheel.prevent="onRackWheel"
      >
        <button
          v-for="item in rackItems"
          :key="item.index"
          class="si-rack-item"
          :class="{ current: item.index === player.currentIndex }"
          type="button"
          :style="rackStyle(item.offset, item.index)"
          :title="`${item.track.name} - ${item.track.artist}`"
          @click="onRackClick($event, item.index)"
        >
          <span class="si-rack-cover">
            <CoverImage :src="item.track.cover" :alt="item.track.name" rounded="md" :icon-size="20" />
          </span>
          <span v-if="item.index === player.currentIndex" class="si-rack-now">
            <i></i><i></i><i></i>
          </span>
          <span class="si-rack-label">{{ item.track.name }}</span>
        </button>
      </div>
      <div class="si-rack-hint">拖动 / 滚轮切换 · 点击专辑播放</div>
    </div>

    <!-- 底栏 -->
    <footer class="si-footer si-chrome" @pointerenter="holdUI(true)" @pointerleave="holdUI(false)">
      <div class="si-progress-row">
        <span class="si-time tabular">{{ formatDuration(player.currentTime) }}</span>
        <input
          class="si-range"
          type="range"
          min="0"
          :max="player.duration > 0 ? player.duration : 1"
          step="0.05"
          :value="progressValue"
          :style="{ '--p': `${progressPct}%` }"
          aria-label="播放进度"
          @input="onSeek"
        />
        <span class="si-time tabular">{{ formatDuration(player.duration || 0) }}</span>
      </div>

      <div class="si-dock-row">
        <div class="si-dock-info">
          <span class="si-queue-num tabular">{{ String(Math.max(0, player.currentIndex) + 1).padStart(2, '0') }}</span>
          <span class="si-queue-sep">/</span>
          <span class="tabular">{{ String(queue.length).padStart(2, '0') }}</span>
          <span class="si-dock-orbit"></span>
          <span>{{ playModeLabel(player.mode) }}</span>
        </div>

        <div class="si-dock" @pointerenter="holdUI(true)" @pointerleave="holdUI(false)">
          <button class="si-dock-btn" type="button" :title="`播放模式：${playModeLabel(player.mode)}`" @click="player.cycleMode()">
            <LxIcon :name="modeIcon" :size="19" />
          </button>
          <button class="si-dock-btn" type="button" title="上一首 (←)" :disabled="queue.length < 2" @click="player.prev()">
            <LxIcon name="prevMusic" :size="30" />
          </button>
          <button
            class="si-dock-btn is-play"
            type="button"
            :title="player.playing ? '暂停 (空格)' : '播放 (空格)'"
            :disabled="!track"
            @click="player.togglePlay()"
          >
            <Loader2 v-if="player.loadingTrack" :size="24" class="spin" />
            <LxIcon
              v-else
              :name="player.playing ? 'pause' : 'play'"
              :size="38"
              :class="{ 'si-play-glyph': !player.playing }"
            />
          </button>
          <button class="si-dock-btn" type="button" title="下一首 (→)" :disabled="queue.length < 2" @click="player.next()">
            <LxIcon name="nextMusic" :size="30" />
          </button>
          <button
            class="si-dock-btn si-like"
            :class="{ liked: track ? user.isLiked(track) : false }"
            type="button"
            :title="track && user.isLiked(track) ? '取消喜欢' : '喜欢'"
            :disabled="likeBusy"
            @click="onLike"
          >
            <Loader2 v-if="likeBusy" :size="18" class="spin" />
            <Heart v-else :size="18" :fill="track && user.isLiked(track) ? 'currentColor' : 'none'" />
          </button>
        </div>

        <div class="si-dock-tip">
          <span><kbd>空格</kbd> 播放</span>
          <span><kbd>C</kbd> 视觉</span>
          <span><kbd>Esc</kbd> 返回</span>
        </div>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.si-root {
  --si-a: #6fb9dd;
  --si-b: #e2b07a;
  --si-c: #9aa8ff;
  --si-a-rgb: 111, 185, 221;
  --si-b-rgb: 226, 176, 122;
  --si-c-rgb: 154, 168, 255;
  --si-ink: #f7f9fb;
  --si-ui: rgba(8, 11, 16, 0.42);
  --si-line: rgba(255, 255, 255, 0.13);
  --si-cam-x: 0;
  --si-cam-y: 0;
  --si-cam-zm: 0;
  --si-cam-rx: 0;
  --si-cam-ry: 0;
  --si-mouse-x: 0;
  --si-mouse-y: 0;
  --si-bass: 0;
  --si-energy: 0.1;
  --si-hi: 0;
  --si-rack-step: clamp(94px, 7.9vw, 136px);
  position: fixed;
  inset: 0;
  z-index: 9000;
  overflow: hidden;
  color: #f2f5f8;
  background: #05070a;
  cursor: default;
  user-select: none;
  isolation: isolate;
  font-family: var(--font-sans);
}
.si-root.ui-hidden {
  cursor: none;
}

/* ---------- 氛围背景 ---------- */
.si-ambient {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  background:
    radial-gradient(120% 120% at 50% 45%, rgba(17, 24, 36, 0.35) 0%, rgba(4, 6, 10, 0.92) 68%, #030406 100%);
}
.si-blob {
  position: absolute;
  border-radius: 50%;
  filter: blur(110px);
  pointer-events: none;
  opacity: 0.38;
  transform: translateZ(0);
  will-change: transform;
}
.si-blob-a {
  width: 56vw;
  height: 56vw;
  left: -14vw;
  top: -24vw;
  background: rgb(var(--si-a-rgb));
  opacity: calc(0.27 + var(--si-energy) * 0.16);
  transform: translate3d(calc(var(--si-cam-x) * -70px), calc(var(--si-cam-y) * -40px), 0) scale(calc(1 + var(--si-bass) * 0.06));
  animation: si-blob-drift 24s ease-in-out infinite alternate;
}
.si-blob-b {
  width: 46vw;
  height: 46vw;
  right: -10vw;
  top: -10vw;
  background: rgb(var(--si-b-rgb));
  opacity: calc(0.2 + var(--si-energy) * 0.12);
  transform: translate3d(calc(var(--si-cam-x) * 55px), calc(var(--si-cam-y) * 30px), 0);
  animation: si-blob-drift 31s ease-in-out infinite alternate-reverse;
}
.si-blob-c {
  width: 60vw;
  height: 42vw;
  left: 22vw;
  bottom: -26vw;
  background: rgb(var(--si-c-rgb));
  opacity: 0.16;
  transform: translate3d(calc(var(--si-cam-x) * -35px), calc(var(--si-cam-y) * 25px), 0);
  animation: si-blob-drift 38s ease-in-out infinite alternate;
}
@keyframes si-blob-drift {
  from {
    translate: -2% -1%;
  }
  to {
    translate: 3% 3%;
  }
}
.si-cover-aura {
  position: absolute;
  inset: -14%;
  background-size: cover;
  background-position: center;
  filter: blur(90px) saturate(125%) brightness(0.55);
  opacity: 0.25;
  transform: scale(1.12) translate3d(calc(var(--si-cam-x) * -90px), calc(var(--si-cam-y) * -60px), 0);
}
.si-particles {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.si-vignette {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
  background:
    radial-gradient(92% 84% at 50% 50%, rgba(0, 0, 0, 0) 42%, rgba(0, 0, 0, 0.42) 100%),
    linear-gradient(180deg, rgba(3, 5, 8, 0.55) 0%, rgba(3, 5, 8, 0) 20%, rgba(3, 5, 8, 0) 72%, rgba(3, 5, 8, 0.74) 100%);
}
.si-grain {
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
  opacity: 0.055;
  mix-blend-mode: overlay;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.86' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.65'/%3E%3C/svg%3E");
}

/* ---------- 世界 / 舞台 ---------- */
.si-world {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  transform-style: preserve-3d;
  transform:
    perspective(1500px)
    translate3d(calc(var(--si-cam-x) * -26px), calc(var(--si-cam-y) * -18px), 0)
    rotateX(calc(var(--si-cam-rx) * -0.62deg))
    rotateY(calc(var(--si-cam-ry) * 0.72deg))
    scale(calc(1 + var(--si-cam-zm) + var(--si-bass) * 0.022));
  transition: opacity 0.6s var(--ease);
  will-change: transform;
}
.si-root.is-console-open .si-world {
  transform:
    perspective(1500px)
    translate3d(calc(-128px + var(--si-cam-x) * -26px), calc(var(--si-cam-y) * -18px), 0)
    rotateX(calc(var(--si-cam-rx) * -0.62deg))
    rotateY(calc(var(--si-cam-ry) * 0.72deg))
    scale(calc(1 + var(--si-cam-zm) + var(--si-bass) * 0.022));
}

.si-disc {
  position: absolute;
  left: clamp(26px, 10.2vw, 196px);
  top: 50%;
  width: clamp(88px, 9vw, 138px);
  aspect-ratio: 1;
  margin-top: clamp(-30px, -3vh, -10px);
  transform: translateY(-50%) translateZ(20px);
  opacity: 0.92;
  pointer-events: none;
  transition: opacity 0.35s ease, transform 0.4s var(--ease);
}
.si-root.is-console-open .si-disc {
  opacity: 0;
  transform: translateY(-50%) translateZ(20px) scale(0.94);
}
.si-disc-aura {
  position: absolute;
  inset: -68%;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(var(--si-a-rgb), 0.28) 0%, rgba(var(--si-b-rgb), 0.12) 36%, rgba(0, 0, 0, 0) 70%);
  filter: blur(12px);
  opacity: calc(0.75 + var(--si-bass) * 0.4);
}
.si-disc-rotor {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  overflow: hidden;
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.16),
    0 0 0 10px rgba(6, 9, 13, 0.6),
    0 0 0 11px rgba(255, 255, 255, 0.08),
    0 26px 60px rgba(0, 0, 0, 0.55);
  animation: si-spin 18s linear infinite;
  animation-play-state: paused;
}
.si-disc.spinning .si-disc-rotor {
  animation-play-state: running;
}
.si-disc-rotor :deep(.cover) {
  background: #12161c;
}
.si-disc-groove {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: repeating-radial-gradient(circle at 50% 50%, rgba(255, 255, 255, 0.06) 0 1px, rgba(0, 0, 0, 0) 1px 5px);
  mix-blend-mode: soft-light;
  pointer-events: none;
}
.si-disc-shine {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: conic-gradient(from 20deg, rgba(255, 255, 255, 0.17), rgba(255, 255, 255, 0) 24%, rgba(255, 255, 255, 0) 66%, rgba(255, 255, 255, 0.12));
  mix-blend-mode: screen;
  pointer-events: none;
}
@keyframes si-spin {
  to {
    transform: rotate(360deg);
  }
}

.si-stage {
  position: relative;
  width: min(1120px, 82vw);
  margin-top: -3vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  transform: translateZ(48px);
}
.si-kicker {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  height: 28px;
  padding: 0 14px;
  border-radius: 99px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: rgba(8, 11, 16, 0.26);
  backdrop-filter: blur(14px);
  color: rgba(238, 243, 248, 0.64);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}
.si-kicker-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.32);
}
.si-kicker-dot.on {
  background: rgba(var(--si-a-rgb), 0.96);
  box-shadow: 0 0 10px rgba(var(--si-a-rgb), 0.8);
  animation: si-breathe 2.4s ease-in-out infinite;
}
@keyframes si-breathe {
  50% {
    opacity: 0.42;
  }
}
.si-kicker-sep {
  opacity: 0.34;
}
.si-kicker-trial {
  color: #ffd699;
  letter-spacing: 0.08em;
}

.si-lyric-stage {
  position: relative;
  width: 100%;
  margin-top: clamp(16px, 2.8vh, 30px);
  display: flex;
  flex-direction: column;
  align-items: center;
}
.si-adj-slot {
  position: relative;
  width: 100%;
  height: clamp(26px, 4.2vh, 44px);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.si-line-adj {
  margin: 0;
  max-width: 82%;
  color: rgba(233, 240, 247, 0.34);
  font-family: 'Noto Serif SC', 'Noto Serif CJK SC', 'Source Han Serif SC', 'Songti SC', 'STSong', 'SimSun', serif;
  font-size: clamp(14px, 1.35vw, 20px);
  font-weight: 500;
  letter-spacing: 0.06em;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  filter: blur(0.25px);
}
.si-prev {
  transform: translateY(calc(-2px - var(--si-cam-rx) * 0.6px));
  opacity: 0.56;
}
.si-next {
  transform: translateY(calc(2px - var(--si-cam-rx) * 0.6px));
  opacity: 0.74;
}
.si-lyric-message {
  margin: 0;
  max-width: 70%;
  color: rgba(233, 240, 247, 0.3);
  font-size: 12px;
  letter-spacing: 0.06em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.si-current-slot {
  position: relative;
  width: 100%;
  height: clamp(122px, 20vh, 226px);
  display: flex;
  align-items: center;
  justify-content: center;
  perspective: 1100px;
}
.si-current {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transform-style: preserve-3d;
}
.si-current-text,
.si-current-echo {
  max-width: min(1020px, 88vw);
  padding: 0 10px;
  font-family: 'Noto Serif SC', 'Noto Serif CJK SC', 'Source Han Serif SC', 'Songti SC', 'STSong', 'SimSun', serif;
  font-weight: 700;
  font-size: clamp(38px, 5.35vw, 84px);
  line-height: 1.28;
  letter-spacing: 0.035em;
  text-wrap: balance;
  word-break: keep-all;
  overflow-wrap: anywhere;
}
.si-current.is-long .si-current-text,
.si-current.is-long .si-current-echo {
  font-size: clamp(30px, 4.15vw, 62px);
  line-height: 1.32;
}
.si-current.is-xlong .si-current-text,
.si-current.is-xlong .si-current-echo {
  font-size: clamp(23px, 3.2vw, 46px);
  line-height: 1.36;
}
.si-current-text {
  position: relative;
  z-index: 2;
  color: var(--si-ink);
  text-shadow:
    0 1px 0 rgba(255, 255, 255, 0.22),
    0 16px 44px rgba(0, 0, 0, 0.45),
    0 0 54px rgba(var(--si-a-rgb), calc(0.12 + var(--si-energy) * 0.22));
  transform: translateZ(18px);
  filter: drop-shadow(0 0 26px rgba(var(--si-a-rgb), 0.12));
}
.si-current-echo {
  position: absolute;
  inset: 0;
  z-index: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgb(var(--si-b-rgb));
  opacity: calc(0.15 + var(--si-energy) * 0.1);
  filter: blur(28px);
  transform: translate3d(calc(var(--si-bass) * 4px), calc(8px + var(--si-bass) * 3px), -110px) scale(1.035);
  pointer-events: none;
}
.si-current.is-empty .si-current-text,
.si-current.is-empty {
  color: rgba(239, 245, 250, 0.5);
  font-family: 'Noto Serif SC', 'Noto Serif CJK SC', 'Source Han Serif SC', 'Songti SC', 'STSong', 'SimSun', serif;
  font-size: clamp(26px, 3vw, 42px);
  letter-spacing: 0.12em;
  font-weight: 600;
}
.si-word {
  display: inline-block;
  white-space: pre;
  background-image: linear-gradient(
    90deg,
    #ffffff 0%,
    #ffffff var(--wp),
    rgba(255, 255, 255, 0.32) var(--wp),
    rgba(255, 255, 255, 0.32) 100%
  );
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: transparent;
}
.si-current-echo .si-word,
.si-current-echo {
  -webkit-text-fill-color: currentColor;
}

/* 歌词过渡 */
.si-lyric-enter-active,
.si-lyric-leave-active {
  transition:
    opacity 0.55s cubic-bezier(0.2, 0.72, 0.2, 1),
    transform 0.62s cubic-bezier(0.2, 0.72, 0.2, 1),
    filter 0.55s ease;
}
.si-lyric-enter-from {
  opacity: 0;
  transform: translate3d(0, 46px, -120px) rotateX(-16deg);
  filter: blur(10px);
}
.si-lyric-leave-to {
  opacity: 0;
  transform: translate3d(0, -44px, 70px) rotateX(13deg);
  filter: blur(10px);
}
.si-adj-enter-active,
.si-adj-leave-active {
  transition: opacity 0.38s ease, transform 0.44s var(--ease);
}
.si-adj-enter-from {
  opacity: 0;
  transform: translateY(14px);
}
.si-adj-leave-to {
  opacity: 0;
  transform: translateY(-14px);
}

.si-song-meta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: clamp(4px, 0.6vh, 10px);
  padding: 8px 18px;
  border-radius: 99px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(8, 11, 16, 0.26);
  backdrop-filter: blur(14px);
  color: rgba(235, 241, 247, 0.8);
  font-size: 12px;
  letter-spacing: 0.04em;
  max-width: min(760px, 78vw);
}
.si-song-title {
  font-weight: 600;
  color: rgba(255, 255, 255, 0.92);
}
.si-song-dot {
  opacity: 0.34;
}
.si-song-artist {
  color: rgba(235, 241, 247, 0.68);
}
.si-song-album {
  color: rgba(235, 241, 247, 0.4);
  max-width: 220px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ---------- 顶栏 ---------- */
.si-top {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  z-index: 30;
  height: 66px;
  padding: 0 clamp(18px, 2.4vw, 34px);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  transition: opacity 0.35s ease, transform 0.4s var(--ease);
}
.si-root.ui-hidden .si-top {
  opacity: 0;
  transform: translateY(-10px);
  pointer-events: none;
}
.si-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 13px;
  border-radius: 99px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(10, 14, 19, 0.36);
  backdrop-filter: blur(16px);
  color: rgba(242, 247, 251, 0.84);
  font-size: 12px;
  font-weight: 500;
  transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}
.si-pill:hover {
  background: rgba(255, 255, 255, 0.14);
  border-color: rgba(255, 255, 255, 0.24);
  color: #fff;
}
.si-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: rgba(235, 242, 248, 0.6);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.19em;
}
.si-brand em {
  font-style: normal;
  letter-spacing: 0.1em;
  color: rgba(235, 242, 248, 0.34);
}
.si-top-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.si-round {
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(10, 14, 19, 0.36);
  backdrop-filter: blur(16px);
  color: rgba(240, 246, 250, 0.82);
  transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}
.si-round:hover,
.si-round.active {
  background: rgba(255, 255, 255, 0.16);
  border-color: rgba(255, 255, 255, 0.26);
  color: #fff;
}
.si-round.active {
  border-color: rgba(var(--si-a-rgb), 0.5);
  background: rgba(var(--si-a-rgb), 0.2);
}
.si-round.sm {
  width: 28px;
  height: 28px;
}

/* ---------- 控制台 ---------- */
.si-console {
  position: absolute;
  top: 78px;
  right: clamp(14px, 2.4vw, 32px);
  z-index: 40;
  width: min(326px, calc(100vw - 28px));
  max-height: calc(100vh - 112px);
  overflow-y: auto;
  padding: 18px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.13);
  background: linear-gradient(165deg, rgba(19, 24, 32, 0.8), rgba(8, 11, 16, 0.86));
  box-shadow: 0 26px 80px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(28px) saturate(135%);
  scrollbar-width: thin;
}
.si-console-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 16px;
}
.si-console-kicker {
  display: block;
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.19em;
  color: rgba(var(--si-a-rgb), 0.82);
  margin-bottom: 5px;
}
.si-console-head h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: #f5f8fb;
}
.si-console-sec {
  padding: 13px 0;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}
.si-console-label {
  margin-bottom: 9px;
  font-size: 12px;
  font-weight: 600;
  color: rgba(242, 247, 251, 0.86);
}
.si-seg {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 3px;
  padding: 3px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.06);
}
.si-seg button {
  height: 30px;
  border-radius: 5px;
  color: rgba(236, 242, 248, 0.56);
  font-size: 12px;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.si-seg button:hover {
  color: #fff;
}
.si-seg button.active {
  background: rgba(var(--si-a-rgb), 0.24);
  color: #fff;
  box-shadow: inset 0 0 0 1px rgba(var(--si-a-rgb), 0.36);
}
.si-console-tip {
  margin: 8px 0 0;
  font-size: 11px;
  line-height: 1.55;
  color: rgba(235, 242, 248, 0.42);
}
.si-swatches {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.si-swatch {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  padding: 8px 2px 6px;
  border-radius: 8px;
  border: 1px solid transparent;
  color: rgba(236, 242, 248, 0.56);
  font-size: 10.5px;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}
.si-swatch:hover {
  background: rgba(255, 255, 255, 0.05);
  color: #fff;
}
.si-swatch.active {
  border-color: rgba(var(--si-a-rgb), 0.44);
  background: rgba(var(--si-a-rgb), 0.12);
  color: #fff;
}
.si-swatch-dot {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.24);
  box-shadow: inset 0 0 0 3px rgba(0, 0, 0, 0.2), 0 4px 12px rgba(0, 0, 0, 0.3);
}
.si-swatch-dot.is-auto {
  background: conic-gradient(from 210deg, var(--si-a), var(--si-b), var(--si-c), var(--si-a));
}
.si-swatch-dot.is-aurora {
  background: linear-gradient(135deg, #58d7c4, #4da7f2 58%, #b9ffe8);
}
.si-swatch-dot.is-ember {
  background: linear-gradient(135deg, #ff9b63, #ff5f7e 58%, #ffd38f);
}
.si-swatch-dot.is-violet {
  background: linear-gradient(135deg, #ac8bfa, #ed7bc0 58%, #66b7ff);
}
.si-console-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.si-console-toggle-row .si-console-label {
  margin-bottom: 0;
}
.si-switch {
  position: relative;
  width: 38px;
  height: 22px;
  flex: none;
  border-radius: 99px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  transition: background-color 0.18s ease, border-color 0.18s ease;
}
.si-switch span {
  position: absolute;
  left: 2px;
  top: 50%;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.72);
  transform: translateY(-50%);
  transition: left 0.18s var(--ease), background-color 0.18s ease;
}
.si-switch.on {
  background: rgba(var(--si-a-rgb), 0.36);
  border-color: rgba(var(--si-a-rgb), 0.55);
}
.si-switch.on span {
  left: 18px;
  background: #fff;
}
.si-console-foot {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  padding-top: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  color: rgba(235, 242, 248, 0.38);
  font-size: 10.5px;
}
kbd {
  display: inline-block;
  min-width: 18px;
  padding: 1px 5px;
  margin-right: 3px;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: rgba(240, 246, 250, 0.7);
  font-family: var(--font-mono);
  font-size: 9.5px;
  line-height: 1.5;
  text-align: center;
}
.si-panel-enter-active,
.si-panel-leave-active {
  transition: opacity 0.24s ease, transform 0.28s var(--ease);
}
.si-panel-enter-from,
.si-panel-leave-to {
  opacity: 0;
  transform: translateX(18px) scale(0.985);
}

/* ---------- 3D 歌单架 ---------- */
.si-rack-wrap {
  position: absolute;
  left: 50%;
  bottom: clamp(106px, 13.5vh, 142px);
  z-index: 22;
  width: min(1120px, 90vw);
  height: clamp(112px, 15vh, 158px);
  transform: translateX(-50%);
  transition: opacity 0.35s ease, transform 0.42s var(--ease);
}
.si-root.ui-hidden .si-rack-wrap {
  opacity: 0;
  transform: translateX(-50%) translateY(14px);
  pointer-events: none;
}
.si-root.is-console-open .si-rack-wrap {
  opacity: 0.14;
  pointer-events: none;
}
.si-rack {
  position: relative;
  width: 100%;
  height: 100%;
  perspective: 1050px;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  touch-action: none;
  cursor: grab;
}
.si-root.is-dragging .si-rack {
  cursor: grabbing;
}
.si-rack::after {
  content: '';
  position: absolute;
  left: 12%;
  right: 12%;
  bottom: -4px;
  height: 20px;
  border-radius: 50%;
  background: radial-gradient(ellipse at center, rgba(var(--si-a-rgb), 0.18), rgba(0, 0, 0, 0) 70%);
  filter: blur(10px);
  pointer-events: none;
}
.si-rack-item {
  position: absolute;
  left: 50%;
  bottom: 10px;
  width: clamp(74px, 6.1vw, 102px);
  margin-left: calc(clamp(74px, 6.1vw, 102px) / -2);
  padding: 0;
  transform-origin: 50% 92%;
  transition: filter 0.24s ease;
  will-change: transform, opacity;
  backface-visibility: hidden;
}
.si-rack-item:not(.current) {
  filter: saturate(84%) brightness(0.78);
}
.si-rack-item:not(.current):hover {
  filter: saturate(100%) brightness(1);
}
.si-rack-cover {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  border-radius: 9px;
  overflow: hidden;
  background: #0d1015;
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.14),
    0 16px 30px rgba(0, 0, 0, 0.48);
  transition: box-shadow 0.24s ease;
}
.si-rack-item.current .si-rack-cover {
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.34),
    0 0 0 4px rgba(var(--si-a-rgb), 0.24),
    0 0 42px rgba(var(--si-a-rgb), 0.44),
    0 22px 44px rgba(0, 0, 0, 0.58);
}
.si-rack-cover :deep(.cover) {
  background: #11151b;
}
.si-rack-label {
  display: block;
  margin-top: 7px;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: rgba(240, 246, 250, 0.66);
  font-size: 10px;
  line-height: 1.3;
  text-align: center;
  opacity: 0;
  transition: opacity 0.22s ease;
}
.si-rack-item.current .si-rack-label {
  opacity: 0.88;
  color: #fff;
  font-weight: 500;
}
.si-rack-now {
  position: absolute;
  left: 8px;
  bottom: calc(100% - 9px);
  display: inline-flex;
  align-items: flex-end;
  gap: 2px;
  height: 13px;
  padding: 3px 5px;
  border-radius: 4px;
  background: rgba(6, 9, 13, 0.72);
  backdrop-filter: blur(8px);
}
.si-rack-now i {
  display: block;
  width: 2px;
  height: 5px;
  border-radius: 1px;
  background: rgb(var(--si-a-rgb));
  animation: si-bar 0.9s ease-in-out infinite alternate;
}
.si-rack-now i:nth-child(2) {
  height: 8px;
  animation-delay: 0.18s;
}
.si-rack-now i:nth-child(3) {
  height: 4px;
  animation-delay: 0.34s;
}
@keyframes si-bar {
  from {
    transform: scaleY(0.45);
  }
  to {
    transform: scaleY(1);
  }
}
.si-rack-hint {
  position: absolute;
  left: 50%;
  bottom: -13px;
  transform: translateX(-50%);
  white-space: nowrap;
  color: rgba(236, 243, 249, 0.28);
  font-size: 10px;
  letter-spacing: 0.08em;
  opacity: 0;
  transition: opacity 0.3s ease;
  pointer-events: none;
}
.si-rack-wrap:hover .si-rack-hint {
  opacity: 1;
}

/* ---------- 底栏 ---------- */
.si-footer {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 32;
  padding: 0 clamp(20px, 3vw, 42px) clamp(14px, 2vh, 22px);
  transition: opacity 0.35s ease, transform 0.4s var(--ease);
}
.si-root.ui-hidden .si-footer {
  opacity: 0;
  transform: translateY(12px);
  pointer-events: none;
}
.si-progress-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}
.si-time {
  flex: none;
  min-width: 36px;
  color: rgba(235, 242, 248, 0.5);
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.02em;
}
.si-time:last-child {
  text-align: right;
}
.si-range {
  --p: 0%;
  flex: 1;
  min-width: 0;
  height: 22px;
  margin: 0;
  appearance: none;
  -webkit-appearance: none;
  background: transparent;
  cursor: pointer;
}
.si-range::-webkit-slider-runnable-track {
  height: 2.5px;
  border-radius: 99px;
  background: linear-gradient(
    90deg,
    rgba(var(--si-a-rgb), 0.95) 0%,
    rgba(var(--si-a-rgb), 0.95) var(--p),
    rgba(255, 255, 255, 0.17) var(--p),
    rgba(255, 255, 255, 0.17) 100%
  );
}
.si-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 9px;
  height: 9px;
  margin-top: -3.25px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 0 4px rgba(var(--si-a-rgb), 0.22), 0 0 12px rgba(var(--si-a-rgb), 0.7);
  opacity: 0;
  transition: opacity 0.18s ease;
}
.si-range:hover::-webkit-slider-thumb {
  opacity: 1;
}
.si-range::-moz-range-track {
  height: 2.5px;
  border-radius: 99px;
  background: rgba(255, 255, 255, 0.17);
}
.si-range::-moz-range-progress {
  height: 2.5px;
  border-radius: 99px;
  background: rgba(var(--si-a-rgb), 0.95);
}
.si-range::-moz-range-thumb {
  width: 9px;
  height: 9px;
  border: 0;
  border-radius: 50%;
  background: #fff;
}
.si-dock-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 16px;
}
.si-dock-info {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: rgba(236, 243, 249, 0.46);
  font-size: 11px;
  white-space: nowrap;
}
.si-queue-num {
  color: rgba(255, 255, 255, 0.88);
  font-weight: 600;
  font-size: 13px;
}
.si-queue-sep {
  opacity: 0.28;
}
.si-dock-orbit {
  display: inline-block;
  width: 3px;
  height: 3px;
  margin: 0 3px;
  border-radius: 50%;
  background: rgba(var(--si-a-rgb), 0.85);
  box-shadow: 0 0 8px rgba(var(--si-a-rgb), 0.8);
}
.si-dock {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 10px;
  border-radius: 99px;
  border: 1px solid rgba(255, 255, 255, 0.13);
  background: rgba(12, 16, 23, 0.58);
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(20px) saturate(130%);
}
.si-dock-btn {
  width: 42px;
  height: 42px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: rgba(240, 246, 251, 0.76);
  transition: background-color 0.15s ease, color 0.15s ease, transform 0.15s ease;
}
.si-dock-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}
.si-dock-btn:disabled {
  opacity: 0.3;
}
.si-dock-btn.is-play {
  width: 52px;
  height: 52px;
  margin: 0 4px;
  background: rgba(var(--si-a-rgb), 0.9);
  color: #071015;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.18) inset, 0 8px 28px rgba(var(--si-a-rgb), 0.32);
}
.si-dock-btn.is-play:hover {
  background: #fff;
  color: #071015;
  transform: scale(1.04);
}
.si-dock-btn.si-like.liked {
  color: #ff7d94;
}
.si-play-glyph {
  transform: translateX(2px);
}
.si-dock-tip {
  justify-self: end;
  display: inline-flex;
  align-items: center;
  gap: 12px;
  color: rgba(236, 243, 249, 0.36);
  font-size: 10.5px;
  white-space: nowrap;
}
.spin {
  animation: si-spin 0.9s linear infinite;
}
.tabular {
  font-variant-numeric: tabular-nums;
}

@media (max-width: 1780px) {
  .si-disc {
    left: clamp(16px, 3.2vw, 46px);
    top: 19.5%;
    width: clamp(72px, 6.4vw, 104px);
    margin-top: 0;
  }
}
@media (max-width: 1180px) {
  .si-disc {
    display: none;
  }
  .si-stage {
    width: 88vw;
  }
}
@media (max-width: 860px) {
  .si-brand,
  .si-dock-tip,
  .si-dock-info {
    display: none;
  }
  .si-dock-row {
    grid-template-columns: 1fr;
  }
  .si-dock {
    justify-self: center;
  }
  .si-top {
    height: 56px;
  }
  .si-rack-wrap {
    width: 96vw;
  }
  .si-console {
    top: 62px;
    max-height: calc(100vh - 86px);
  }
}
@media (max-height: 650px) {
  .si-current-slot {
    height: 112px;
  }
  .si-current-text,
  .si-current-echo {
    font-size: clamp(30px, 4.4vw, 56px);
  }
  .si-rack-wrap {
    bottom: 94px;
    height: 100px;
  }
  .si-song-album {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .si-blob,
  .si-disc-rotor,
  .si-rack-now i {
    animation: none;
  }
}
</style>
