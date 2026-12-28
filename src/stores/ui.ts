import { defineStore } from 'pinia'
import type { Quality, Track } from '@/api'
import { readJSON, writeJSON } from '@/utils/storage'

export type ThemeMode = 'system' | 'light' | 'dark'

interface Settings {
  theme: ThemeMode
  quality: Quality
  closeToTray: boolean
}

export interface ToastItem {
  id: number
  message: string
  type: 'info' | 'success' | 'warning' | 'error'
}

const SETTINGS_KEY = 'kg.settings.v1'

function loadSettings(): Settings {
  const raw = readJSON<Partial<Settings>>(SETTINGS_KEY, {})
  return {
    theme: raw.theme === 'dark' || raw.theme === 'light' || raw.theme === 'system' ? raw.theme : 'system',
    quality: raw.quality === '320' || raw.quality === 'flac' || raw.quality === 'high' ? raw.quality : '128',
    closeToTray: raw.closeToTray !== false,
  }
}

function desktopBridge(): any {
  return (window as any).kgDesktop || null
}

export const useUiStore = defineStore('ui', {
  state: () => ({
    settings: loadSettings(),
    toasts: [] as ToastItem[],
    queueOpen: false,
    addTrack: null as Track | null,
    mediaListenerBound: false,
  }),
  actions: {
    init() {
      this.applyTheme()
      if (!this.mediaListenerBound) {
        this.mediaListenerBound = true
        const mq = window.matchMedia('(prefers-color-scheme: dark)')
        mq.addEventListener('change', () => {
          if (this.settings.theme === 'system') this.applyTheme()
        })
      }
      const bridge = desktopBridge()
      if (bridge && typeof bridge.getDesktopSettings === 'function') {
        bridge
          .getDesktopSettings()
          .then((s: any) => {
            if (s && typeof s.closeToTray === 'boolean' && s.closeToTray !== this.settings.closeToTray) {
              this.settings.closeToTray = s.closeToTray
              writeJSON(SETTINGS_KEY, this.settings)
            }
          })
          .catch(() => {})
      }
    },
    applyTheme() {
      const mode = this.settings.theme
      const dark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    },
    setTheme(theme: ThemeMode) {
      this.settings.theme = theme
      writeJSON(SETTINGS_KEY, this.settings)
      this.applyTheme()
    },
    setQuality(quality: Quality) {
      this.settings.quality = quality
      writeJSON(SETTINGS_KEY, this.settings)
    },
    setCloseToTray(enabled: boolean) {
      this.settings.closeToTray = Boolean(enabled)
      writeJSON(SETTINGS_KEY, this.settings)
      const bridge = desktopBridge()
      if (bridge && typeof bridge.setCloseToTray === 'function') {
        bridge.setCloseToTray(Boolean(enabled)).catch(() => {})
      }
    },
    applyDesktopCloseToTray(enabled: boolean) {
      if (this.settings.closeToTray === Boolean(enabled)) return
      this.settings.closeToTray = Boolean(enabled)
      writeJSON(SETTINGS_KEY, this.settings)
    },
    toast(message: string, type: ToastItem['type'] = 'info', timeout = 3400) {
      if (!message) return
      const id = Date.now() + Math.random()
      this.toasts.push({ id, message, type })
      if (this.toasts.length > 4) this.toasts.shift()
      window.setTimeout(() => this.dismissToast(id), timeout)
    },
    dismissToast(id: number) {
      this.toasts = this.toasts.filter((t) => t.id !== id)
    },
    openAddToPlaylist(track: Track) {
      this.addTrack = track
    },
    closeAddToPlaylist() {
      this.addTrack = null
    },
  },
})