import { defineStore } from 'pinia'
import type { Quality, Track } from '@/api'
import { readJSON, writeJSON } from '@/utils/storage'

export type ThemeMode = 'system' | 'light' | 'dark'

interface Settings {
  theme: ThemeMode
  quality: Quality
  closeToTray: boolean
  autoClaimVip: boolean
  updateThreads: number
  createdCollapsed: boolean
  collectedCollapsed: boolean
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
    autoClaimVip: raw.autoClaimVip !== false,
    updateThreads: [4, 8, 12, 16].includes(Number(raw.updateThreads)) ? Number(raw.updateThreads) : 8,
    createdCollapsed: raw.createdCollapsed === true,
    collectedCollapsed: raw.collectedCollapsed === true,
  }
}

function mirrorSettingsToDb(settings: Settings) {
  try {
    fetch('/api/local/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'ui_settings', value: settings }),
    }).catch(() => {})
  } catch {}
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
    persistSettings() {
      writeJSON(SETTINGS_KEY, this.settings)
      mirrorSettingsToDb(this.settings)
    },
    setTheme(theme: ThemeMode) {
      this.settings.theme = theme
      this.persistSettings()
      this.applyTheme()
    },
    setQuality(quality: Quality) {
      this.settings.quality = quality
      this.persistSettings()
    },
    setCloseToTray(enabled: boolean) {
      this.settings.closeToTray = Boolean(enabled)
      this.persistSettings()
      const bridge = desktopBridge()
      if (bridge && typeof bridge.setCloseToTray === 'function') {
        bridge.setCloseToTray(Boolean(enabled)).catch(() => {})
      }
    },
    setAutoClaimVip(enabled: boolean) {
      this.settings.autoClaimVip = Boolean(enabled)
      this.persistSettings()
    },
    setUpdateThreads(threads: number) {
      this.settings.updateThreads = [4, 8, 12, 16].includes(Number(threads)) ? Number(threads) : 8
      this.persistSettings()
    },
    setPlaylistGroupCollapsed(group: 'created' | 'collected', collapsed: boolean) {
      if (group === 'created') this.settings.createdCollapsed = Boolean(collapsed)
      else this.settings.collectedCollapsed = Boolean(collapsed)
      this.persistSettings()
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