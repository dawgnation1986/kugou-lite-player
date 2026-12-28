import { defineStore } from 'pinia'
import type { Quality, Track } from '@/api'
import { readJSON, writeJSON } from '@/utils/storage'

export type ThemeMode = 'system' | 'light' | 'dark'

interface Settings {
  theme: ThemeMode
  quality: Quality
}

export interface ToastItem {
  id: number
  message: string
  type: 'info' | 'success' | 'warning' | 'error'
}

const SETTINGS_KEY = 'kg.settings.v1'

export const useUiStore = defineStore('ui', {
  state: () => ({
    settings: readJSON<Settings>(SETTINGS_KEY, { theme: 'system', quality: '128' }),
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