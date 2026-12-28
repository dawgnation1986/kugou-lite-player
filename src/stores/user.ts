import { defineStore } from 'pinia'
import { api, type Playlist, type SessionInfo, type Track, type UserProfile } from '@/api'

export const useUserStore = defineStore('user', {
  state: () => ({
    loaded: false,
    loggedIn: false,
    user: null as UserProfile | null,
    playlists: [] as Playlist[],
    playlistsLoading: false,
    cloudHistory: [] as Track[],
    cloudHistoryLoaded: false,
    cloudHistoryLoading: false,
    cloudError: '',
    lastSyncAt: 0,
  }),
  getters: {
    likePlaylist(state): Playlist | null {
      return state.playlists.find((p) => p.name === '我喜欢') || null
    },
    createdPlaylists(state): Playlist[] {
      const uid = String(state.user?.userid || '')
      return state.playlists.filter((p) => p.name === '我喜欢' || String(p.createUserId) === uid)
    },
    collectedPlaylists(state): Playlist[] {
      const uid = String(state.user?.userid || '')
      return state.playlists.filter((p) => p.name !== '我喜欢' && String(p.createUserId) !== uid)
    },
  },
  actions: {
    applySession(s: SessionInfo) {
      this.loggedIn = Boolean(s.loggedIn)
      this.user = s.user || null
      this.loaded = true
      if (!this.loggedIn) {
        this.playlists = []
        this.cloudHistory = []
        this.cloudHistoryLoaded = false
        this.cloudError = ''
      }
    },
    async init() {
      try {
        const s = await api.session()
        this.applySession(s)
        if (this.loggedIn) this.loadPlaylists()
      } catch {
        this.loaded = true
      }
    },
    async refreshSession() {
      try {
        const s = await api.session()
        this.applySession(s)
        if (this.loggedIn) this.loadPlaylists()
      } catch {}
    },
    async loadPlaylists(force = false) {
      if (!this.loggedIn) return
      if (this.playlistsLoading) return
      if (!force && this.playlists.length) return
      this.playlistsLoading = true
      try {
        const r = await api.myPlaylists()
        this.playlists = r.playlists || []
      } catch (e: any) {
        if (e?.status === 401 || e?.code === 'NOT_LOGGED_IN' || e?.code === 'LOGIN_EXPIRED') {
          this.applySession({ loggedIn: false, user: null })
        }
      } finally {
        this.playlistsLoading = false
      }
    },
    async logout() {
      try {
        await api.logout()
      } catch {}
      this.applySession({ loggedIn: false, user: null })
    },
    async syncPlay(track: Track) {
      if (!this.loggedIn || !track.mixId) return
      try {
        const r = await api.reportPlay(track.mixId)
        if (r.ok) this.lastSyncAt = Date.now()
      } catch {}
    },
    async loadCloudHistory(force = false) {
      if (!this.loggedIn) return
      if (this.cloudHistoryLoading) return
      if (this.cloudHistoryLoaded && !force) return
      this.cloudHistoryLoading = true
      this.cloudError = ''
      try {
        const r = await api.myHistory()
        this.cloudHistory = r.tracks || []
        this.cloudHistoryLoaded = true
      } catch (e: any) {
        this.cloudError = e?.message || '加载云端历史失败'
        if (e?.status === 401 || e?.code === 'LOGIN_EXPIRED') {
          this.applySession({ loggedIn: false, user: null })
        }
      } finally {
        this.cloudHistoryLoading = false
      }
    },
  },
})