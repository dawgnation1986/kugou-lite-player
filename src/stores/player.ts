import { defineStore } from 'pinia'
import { api, type Track } from '@/api'
import { useUiStore } from './ui'
import { useUserStore } from './user'
import { readJSON, readRaw, writeJSON } from '@/utils/storage'

export type PlayMode = 'order' | 'repeat' | 'repeat-one' | 'shuffle'

export interface HistoryEntry {
  track: Track
  playedAt: number
}

interface PersistedPlayer {
  queue: Track[]
  index: number
  time: number
  volume: number
  muted: boolean
  mode: PlayMode
  playbackRate?: number
  updatedAt?: number
}

const PLAYER_KEY = 'kg.player.v1'
const HISTORY_KEY = 'kg.history.v1'
const HISTORY_LIMIT = 100
const MODE_LABEL: Record<PlayMode, string> = {
  order: '顺序播放',
  repeat: '列表循环',
  'repeat-one': '单曲循环',
  shuffle: '随机播放',
}
const MODE_ORDER: PlayMode[] = ['order', 'repeat', 'repeat-one', 'shuffle']

let audio: HTMLAudioElement | null = null
let sleepInterval = 0

function getAudio(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio()
    audio.preload = 'auto'
  }
  return audio
}

export function playModeLabel(mode: PlayMode): string {
  return MODE_LABEL[mode] || '列表循环'
}

export function nextPlayMode(mode: PlayMode): PlayMode {
  const i = MODE_ORDER.indexOf(mode)
  return MODE_ORDER[(i + 1) % MODE_ORDER.length]
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

export const usePlayerStore = defineStore('player', {
  state: () => ({
    queue: [] as Track[],
    currentIndex: -1,
    playing: false,
    loadingTrack: false,
    currentTime: 0,
    duration: 0,
    volume: 0.8,
    muted: false,
    mode: 'repeat' as PlayMode,
    playbackRate: 1,
    sleepEndAt: 0,
    sleepRemainingSec: 0,
    sleepOnTrackEnd: false,
    sleepLabel: '',
    trial: false,
    qualityLabel: '',
    resolvedQuality: '',
    errorMessage: '',
    localHistory: [] as HistoryEntry[],
    lyricsCache: {} as Record<string, string>,
    pendingSeek: 0,
    audioLoadedHash: '',
    inited: false,
    playToken: 0,
    errorHandledHash: '',
    _ignoreAudioError: false,
    persistTimer: 0,
  }),
  getters: {
    currentTrack(state): Track | null {
      if (state.currentIndex < 0 || state.currentIndex >= state.queue.length) return null
      return state.queue[state.currentIndex]
    },
    hasPrevNext(state): boolean {
      return state.queue.length > 1
    },
  },
  actions: {
    init() {
      if (this.inited) return
      this.inited = true
      const saved = readJSON<PersistedPlayer>(PLAYER_KEY, {
        queue: [],
        index: -1,
        time: 0,
        volume: 0.8,
        muted: false,
        mode: 'repeat',
      })
      this.queue = Array.isArray(saved.queue) ? saved.queue.filter((t) => t && t.hash) : []
      this.currentIndex = this.queue.length ? clamp(Number(saved.index) || 0, 0, this.queue.length - 1) : -1
      if (this.queue.length === 0) this.currentIndex = -1
      this.pendingSeek = Math.max(0, Number(saved.time) || 0)
      this.currentTime = this.pendingSeek
      this.duration = this.currentTrack?.duration || 0
      this.volume = clamp(Number(saved.volume ?? 0.8), 0, 1)
      this.muted = Boolean(saved.muted)
      this.mode = MODE_ORDER.includes(saved.mode) ? saved.mode : 'repeat'
      this.playbackRate = [0.75, 1, 1.25, 1.5, 2].includes(Number(saved.playbackRate)) ? Number(saved.playbackRate) : 1
      const hist = readRaw<HistoryEntry[]>(HISTORY_KEY, [])
      this.localHistory = Array.isArray(hist) ? hist.filter((h) => h && h.track && h.track.hash) : []

      const a = getAudio()
      a.volume = this.volume
      a.muted = this.muted
      a.defaultPlaybackRate = this.playbackRate
      a.playbackRate = this.playbackRate

      a.addEventListener('timeupdate', () => {
        if (this.audioLoadedHash) this.currentTime = a.currentTime
      })
      a.addEventListener('durationchange', () => {
        if (this.audioLoadedHash && Number.isFinite(a.duration) && a.duration > 0) this.duration = a.duration
      })
      a.addEventListener('play', () => {
        this.playing = true
      })
      a.addEventListener('pause', () => {
        this.playing = false
      })
      a.addEventListener('ended', () => this.handleEnded())
      a.addEventListener('error', () => {
        if (this._ignoreAudioError || !this.audioLoadedHash) return
        const track = this.currentTrack
        if (!track || this.errorHandledHash === track.hash) return
        this.errorHandledHash = track.hash
        this.playing = false
        this.errorMessage = '音频加载失败，可能是播放链接已过期'
        useUiStore().toast('音频加载失败，正在尝试下一首', 'warning')
        window.setTimeout(() => {
          if (this.currentTrack?.hash === track.hash) this.next(true)
        }, 600)
      })

      window.addEventListener('beforeunload', () => this.persistNow())
      window.setInterval(() => {
        if (this.playing) this.persistNow()
      }, 5000)

      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.setActionHandler('play', () => this.togglePlay())
          navigator.mediaSession.setActionHandler('pause', () => this.togglePlay())
          navigator.mediaSession.setActionHandler('previoustrack', () => this.prev())
          navigator.mediaSession.setActionHandler('nexttrack', () => this.next())
        } catch {}
      }
    },

    persistNow() {
      const a = audio
      const time = this.audioLoadedHash && a ? a.currentTime : this.pendingSeek || this.currentTime
      writeJSON(PLAYER_KEY, {
        queue: this.queue,
        index: this.currentIndex,
        time: Number.isFinite(time) ? time : 0,
        volume: this.volume,
        muted: this.muted,
        mode: this.mode,
        playbackRate: this.playbackRate,
        updatedAt: Date.now(),
      } satisfies PersistedPlayer)
    },
    schedulePersist() {
      if (this.persistTimer) return
      this.persistTimer = window.setTimeout(() => {
        this.persistTimer = 0
        this.persistNow()
      }, 120)
    },

    saveLocalHistory(track: Track) {
      const entry: HistoryEntry = { track, playedAt: Date.now() }
      this.localHistory = [entry, ...this.localHistory.filter((h) => h.track.hash !== track.hash)].slice(0, HISTORY_LIMIT)
      writeJSON(HISTORY_KEY, this.localHistory)
    },
    clearLocalHistory() {
      this.localHistory = []
      writeJSON(HISTORY_KEY, this.localHistory)
    },

    onTrackStarted(track: Track) {
      this.saveLocalHistory(track)
      useUserStore().syncPlay(track)
      try {
        document.title = `${track.name} - ${track.artist} · 概念播放器`
      } catch {}
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: track.name,
            artist: track.artist,
            album: track.album || '',
            artwork: track.cover ? [{ src: track.cover, sizes: '480x480', type: 'image/jpeg' }] : [],
          })
        } catch {}
      }
    },

    async playAt(index: number, opts: { autoplay?: boolean; startAt?: number; force?: boolean } = {}) {
      if (!this.queue.length) return
      const len = this.queue.length
      index = ((index % len) + len) % len
      const track = this.queue[index]
      const ui = useUiStore()
      const a = getAudio()
      const sameLoaded = this.currentIndex === index && this.audioLoadedHash === track.hash && Boolean(a.src) && !opts.force
      const token = ++this.playToken
      this.currentIndex = index
      this.errorMessage = ''
      this.errorHandledHash = ''

      if (sameLoaded) {
        if (opts.startAt !== undefined) {
          try {
            a.currentTime = opts.startAt
          } catch {}
        }
        if (opts.autoplay !== false) {
          this.playing = true
          try {
            await a.play()
          } catch {
            if (token === this.playToken) this.playing = false
          }
        }
        this.schedulePersist()
        return
      }

      this.loadingTrack = true
      this.playing = false
      this.trial = false
      this.qualityLabel = ''
      this.resolvedQuality = ''
      this.audioLoadedHash = ''
      this.currentTime = opts.startAt || 0
      this.duration = track.duration || 0
      this.pendingSeek = 0

      this._ignoreAudioError = true
      try {
        a.pause()
      } catch {}
      a.removeAttribute('src')
      try {
        a.load()
      } catch {}
      this._ignoreAudioError = false
      this.schedulePersist()

      try {
        const res = await api.songUrl({
          hash: track.hash,
          quality: ui.settings.quality,
          albumId: track.albumId,
          mixId: track.mixId,
        })
        if (token !== this.playToken) return

        if (!res.ok || !res.url) {
          this.loadingTrack = false
          const msg = res.message || '暂时无法播放这首歌'
          this.errorMessage = msg
          if (res.code === 'LOGIN_EXPIRED') {
            useUserStore().applySession({ loggedIn: false, user: null })
            ui.toast('登录已过期，请重新登录后再播放', 'warning')
          } else {
            ui.toast(msg, 'warning')
          }
          if (this.queue.length > 1 && res.code !== 'VIP_REQUIRED') {
            window.setTimeout(() => {
              if (token === this.playToken) this.next(true)
            }, 900)
          }
          return
        }

        this._ignoreAudioError = true
        this.audioLoadedHash = track.hash
        this.resolvedQuality = res.quality || '128'
        this.qualityLabel = res.qualityLabel || ''
        this.trial = Boolean(res.trial)
        this.duration = Number(res.timeLength) || track.duration || 0
        if (res.downgraded) {
          ui.toast(`所选音质不可用，已自动降级为 ${res.qualityLabel || res.quality}`, 'info')
        }
        if (res.trial) {
          ui.toast('当前为 60 秒试听片段，登录并开通权益后可听完整版', 'info', 4200)
        }
        a.volume = this.volume
        a.muted = this.muted
        a.defaultPlaybackRate = this.playbackRate
        a.src = res.url
        try {
          a.playbackRate = this.playbackRate
        } catch {}
        const startAt = opts.startAt || 0
        const applyStart = () => {
          if (startAt > 0 && token === this.playToken) {
            const max = this.duration > 1 ? this.duration - 1 : startAt
            try {
              a.currentTime = Math.min(startAt, max)
            } catch {}
          }
        }
        if (a.readyState >= 1) applyStart()
        else a.addEventListener('loadedmetadata', applyStart, { once: true })
        this.loadingTrack = false
        this._ignoreAudioError = false
        this.schedulePersist()

        if (opts.autoplay !== false) {
          this.playing = true
          try {
            await a.play()
          } catch (e: any) {
            if (token === this.playToken) {
              this.playing = false
              if (e?.name !== 'AbortError') {
                // 若是自动切歌触发的播放限制，等用户手动点一次播放即可
                if (this.currentTrack?.hash === track.hash && this.audioLoadedHash === track.hash) {
                  ui.toast('点击播放按钮开始播放', 'info')
                }
              }
            }
          }
        }
        if (token === this.playToken) this.onTrackStarted(track)
      } catch (e: any) {
        if (token !== this.playToken) return
        this.loadingTrack = false
        const msg = e?.message || '获取播放地址失败'
        this.errorMessage = msg
        ui.toast(msg, 'error')
        if (this.queue.length > 1) {
          window.setTimeout(() => {
            if (token === this.playToken) this.next(true)
          }, 1000)
        }
      }
    },

    async togglePlay() {
      const ui = useUiStore()
      if (!this.queue.length) {
        ui.toast('播放队列是空的，先挑几首歌吧', 'info')
        return
      }
      const a = getAudio()
      if (!this.audioLoadedHash) {
        const idx = this.currentIndex >= 0 ? this.currentIndex : 0
        await this.playAt(idx, { autoplay: true, startAt: this.pendingSeek || undefined })
        return
      }
      if (this.loadingTrack) return
      if (a.paused) {
        this.playing = true
        try {
          await a.play()
        } catch {
          this.playing = false
        }
      } else {
        a.pause()
        this.playing = false
      }
    },

    next(auto = false) {
      if (!this.queue.length) return
      if (this.queue.length === 1) {
        this.playAt(0, { autoplay: true, force: true })
        return
      }
      let idx: number
      if (this.mode === 'shuffle' && auto !== undefined) {
        idx = this.randomOtherIndex()
      } else if (this.mode === 'shuffle') {
        idx = this.randomOtherIndex()
      } else {
        idx = (this.currentIndex + 1) % this.queue.length
      }
      this.playAt(idx, { autoplay: true })
    },

    prev() {
      if (!this.queue.length) return
      const a = getAudio()
      if (this.audioLoadedHash && a.currentTime > 3) {
        this.seek(0)
        return
      }
      const len = this.queue.length
      if (len === 1) {
        this.playAt(0, { autoplay: true, force: true })
        return
      }
      const idx = this.mode === 'shuffle' ? this.randomOtherIndex() : (this.currentIndex - 1 + len) % len
      this.playAt(idx, { autoplay: true })
    },

    randomOtherIndex(): number {
      const len = this.queue.length
      if (len <= 1) return 0
      const cur = this.currentIndex
      let idx = cur
      let guard = 0
      while (idx === cur && guard < 20) {
        idx = Math.floor(Math.random() * len)
        guard += 1
      }
      return idx
    },

    handleEnded() {
      if (this.sleepOnTrackEnd) {
        this.sleepOnTrackEnd = false
        this.sleepLabel = ''
        this.playing = false
        this.currentTime = 0
        try {
          const a = getAudio()
          a.pause()
          a.currentTime = 0
        } catch {}
        useUiStore().toast('定时关闭：播完当前歌曲已暂停', 'info', 2600)
        return
      }
      if (this.mode === 'repeat-one') {
        const a = getAudio()
        try {
          a.currentTime = 0
          a.play().catch(() => {})
        } catch {}
        return
      }
      if (this.mode === 'order' && this.currentIndex >= this.queue.length - 1) {
        this.playing = false
        try {
          const a = getAudio()
          a.currentTime = 0
        } catch {}
        this.currentTime = 0
        return
      }
      this.next(true)
    },

    seek(seconds: number) {
      const target = clamp(Number(seconds) || 0, 0, this.duration || 0)
      this.currentTime = target
      if (this.audioLoadedHash) {
        try {
          getAudio().currentTime = target
        } catch {}
      } else {
        this.pendingSeek = target
      }
      this.schedulePersist()
    },

    setPlaybackRate(rate: number) {
      const allowed = [0.75, 1, 1.25, 1.5, 2]
      this.playbackRate = allowed.includes(Number(rate)) ? Number(rate) : 1
      const a = getAudio()
      try {
        a.defaultPlaybackRate = this.playbackRate
        a.playbackRate = this.playbackRate
      } catch {}
      this.schedulePersist()
    },
    setSleepTimer(opt: number | 'track' | null) {
      const ui = useUiStore()
      if (sleepInterval) {
        window.clearInterval(sleepInterval)
        sleepInterval = 0
      }
      this.sleepEndAt = 0
      this.sleepRemainingSec = 0
      this.sleepOnTrackEnd = false
      this.sleepLabel = ''
      if (opt === 'track') {
        this.sleepOnTrackEnd = true
        this.sleepLabel = '播完当前'
        ui.toast('定时关闭：播完当前歌曲后自动暂停', 'info', 2200)
        return
      }
      if (typeof opt === 'number' && opt > 0) {
        this.sleepEndAt = Date.now() + opt * 60000
        this.sleepRemainingSec = opt * 60
        this.sleepLabel = `${opt} 分钟`
        ui.toast(`定时关闭已开启：${opt} 分钟后自动暂停`, 'info', 2200)
        sleepInterval = window.setInterval(() => {
          const left = Math.max(0, Math.ceil((this.sleepEndAt - Date.now()) / 1000))
          this.sleepRemainingSec = left
          if (left <= 0) {
            if (sleepInterval) {
              window.clearInterval(sleepInterval)
              sleepInterval = 0
            }
            this.sleepEndAt = 0
            this.sleepLabel = ''
            if (this.playing) {
              try {
                getAudio().pause()
              } catch {}
              this.playing = false
            }
            useUiStore().toast('定时关闭时间到，已暂停播放', 'info', 2600)
          }
        }, 1000)
      }
    },
    setVolume(v: number) {
      this.volume = clamp(v, 0, 1)
      const a = getAudio()
      a.volume = this.volume
      if (this.volume > 0 && this.muted) this.muted = false
      a.muted = this.muted
      this.schedulePersist()
    },
    toggleMute() {
      this.muted = !this.muted
      getAudio().muted = this.muted
      this.schedulePersist()
    },
    cycleMode() {
      this.mode = nextPlayMode(this.mode)
      useUiStore().toast(playModeLabel(this.mode), 'info', 1600)
      this.schedulePersist()
    },

    playList(tracks: Track[], startIndex = 0, opts: { shuffle?: boolean } = {}) {
      const list = (tracks || []).filter((t) => t && t.hash)
      if (!list.length) {
        useUiStore().toast('这里还没有可播放的歌曲', 'info')
        return
      }
      let finalList = list.slice()
      let index = clamp(startIndex, 0, finalList.length - 1)
      if (opts.shuffle) {
        for (let i = finalList.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1))
          ;[finalList[i], finalList[j]] = [finalList[j], finalList[i]]
        }
        index = 0
      }
      this.playToken += 1
      this.queue = finalList
      this.currentIndex = -1
      this.audioLoadedHash = ''
      this.playing = false
      this.errorMessage = ''
      this.playAt(index, { autoplay: true })
    },

    playNext(track: Track) {
      if (!track || !track.hash) return
      const ui = useUiStore()
      if (!this.queue.length) {
        this.queue = [track]
        this.currentIndex = -1
        ui.toast('已添加到下一首播放', 'success', 1800)
        this.schedulePersist()
        return
      }
      const at = this.currentIndex >= 0 ? this.currentIndex + 1 : 0
      this.queue.splice(at, 0, track)
      if (this.currentIndex < 0) this.currentIndex = 0
      ui.toast('已添加到下一首播放', 'success', 1800)
      this.schedulePersist()
    },

    addToQueue(track: Track) {
      if (!track || !track.hash) return
      const ui = useUiStore()
      this.queue.push(track)
      if (this.currentIndex < 0) this.currentIndex = 0
      ui.toast('已加入播放队列', 'success', 1800)
      this.schedulePersist()
    },

    removeFromQueue(index: number) {
      if (index < 0 || index >= this.queue.length) return
      const wasCurrent = index === this.currentIndex
      const wasPlaying = this.playing
      this.queue.splice(index, 1)
      if (!this.queue.length) {
        this.stopAndReset()
        return
      }
      if (index < this.currentIndex) {
        this.currentIndex -= 1
      } else if (wasCurrent) {
        const nextIndex = Math.min(index, this.queue.length - 1)
        this.audioLoadedHash = ''
        const a = getAudio()
        const wasIgnore = this._ignoreAudioError
        this._ignoreAudioError = true
        try {
          a.pause()
          a.removeAttribute('src')
          a.load()
        } catch {}
        this._ignoreAudioError = wasIgnore
        if (wasPlaying) this.playAt(nextIndex, { autoplay: true })
        else {
          this.currentIndex = nextIndex
          this.currentTime = 0
          this.duration = this.queue[nextIndex].duration || 0
          this.trial = false
          this.qualityLabel = ''
        }
      }
      this.schedulePersist()
    },

    clearQueue() {
      this.stopAndReset()
    },

    stopAndReset() {
      this.playToken += 1
      this._ignoreAudioError = true
      try {
        const a = getAudio()
        a.pause()
        a.removeAttribute('src')
        a.load()
      } catch {}
      this._ignoreAudioError = false
      this.queue = []
      this.currentIndex = -1
      this.playing = false
      this.loadingTrack = false
      this.currentTime = 0
      this.duration = 0
      this.trial = false
      this.qualityLabel = ''
      this.resolvedQuality = ''
      this.audioLoadedHash = ''
      this.pendingSeek = 0
      this.errorMessage = ''
      try {
        document.title = '概念播放器 · Kugou Lite'
      } catch {}
      this.schedulePersist()
    },

    async fetchLyrics(track: Track): Promise<{ ok: boolean; krc: string; message?: string }> {
      if (!track || !track.hash) return { ok: false, krc: '' }
      const cached = this.lyricsCache[track.hash]
      if (cached) return { ok: true, krc: cached }
      try {
        const r = await api.lyric({ hash: track.hash, name: track.name, artist: track.artist })
        if (r.ok && r.krc) {
          this.lyricsCache[track.hash] = r.krc
          return { ok: true, krc: r.krc }
        }
        return { ok: false, krc: '', message: r.message || '暂无歌词' }
      } catch (e: any) {
        return { ok: false, krc: '', message: e?.message || '歌词加载失败' }
      }
    },
  },
})