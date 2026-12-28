import { defineStore } from 'pinia'
import { api, type MeProfileData, type Playlist, type SessionInfo, type Track, type UserProfile } from '@/api'
import { useUiStore } from '@/stores/ui'
import { readJSON, writeJSON } from '@/utils/storage'

const VIP_AUTO_CLAIM_KEY = 'kg.vipAutoClaim.v1'

function beijingDay(): string {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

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
    likedHashes: [] as string[],
    likedMixIds: [] as string[],
    likeFileMap: {} as Record<string, string>,
    likesListid: '',
    likesLoaded: false,
    likesLoading: false,
    likeBusy: [] as string[],
    likesOwner: '',
    me: null as MeProfileData | null,
    meLoading: false,
    meError: '',
    vipAutoClaim: readJSON<{ uid: string; day: string; ok: boolean; message: string; at: number } | null>(VIP_AUTO_CLAIM_KEY, null),
    vipClaiming: false,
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
    isLiked(state) {
      const hashes = new Set(state.likedHashes.map((h) => h.toUpperCase()))
      const mixIds = new Set(state.likedMixIds.map((m) => String(m)))
      return (track: Track | null | undefined): boolean => {
        if (!track) return false
        if (track.hash && hashes.has(String(track.hash).toUpperCase())) return true
        if (track.mixId && mixIds.has(String(track.mixId))) return true
        return false
      }
    },
    isLikeBusy(state) {
      const set = new Set(state.likeBusy.map((h) => h.toUpperCase()))
      return (track: Track | null | undefined): boolean => Boolean(track && set.has(String(track.hash).toUpperCase()))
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
        this.likedHashes = []
        this.likedMixIds = []
        this.likeFileMap = {}
        this.likesListid = ''
        this.likesLoaded = false
        this.likesLoading = false
        this.me = null
        this.meError = ''
      } else {
        // 切换账号时重新拉取喜欢状态
        const uid = String(s.user?.userid || '')
        if (this.likesOwner && this.likesOwner !== uid) {
          this.likedHashes = []
          this.likedMixIds = []
          this.likeFileMap = {}
          this.likesListid = ''
          this.likesLoaded = false
        }
        this.likesOwner = uid
      }
    },
    async init() {
      try {
        const s = await api.session()
        this.applySession(s)
        if (this.loggedIn) {
          this.loadPlaylists()
          this.loadLikes()
          this.loadMe()
          this.maybeAutoClaimVip()
        }
      } catch {
        this.loaded = true
      }
    },
    async refreshSession() {
      try {
        const s = await api.session()
        this.applySession(s)
        if (this.loggedIn) {
          this.loadPlaylists(true)
          this.loadLikes(true)
          this.loadMe(true)
          this.maybeAutoClaimVip()
        }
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
    _setLikesFromResult(r: { listid?: string; hashes?: string[]; items?: Array<{ hash: string; mixId?: string; fileId?: string }>; fileMap?: Record<string, string> }) {
      const hashes: string[] = []
      const mixIds: string[] = []
      const map: Record<string, string> = { ...(r.fileMap || {}) }
      for (const h of r.hashes || []) if (h) hashes.push(String(h).toUpperCase())
      for (const it of r.items || []) {
        if (it.hash) hashes.push(String(it.hash).toUpperCase())
        if (it.mixId) mixIds.push(String(it.mixId))
        if (it.fileId && it.hash) map[String(it.hash).toUpperCase()] = String(it.fileId)
      }
      this.likedHashes = Array.from(new Set(hashes))
      this.likedMixIds = Array.from(new Set(mixIds))
      this.likeFileMap = map
      this.likesListid = String(r.listid || '')
    },
    async loadLikes(force = false) {
      if (!this.loggedIn) return
      if (this.likesLoading) return
      if (this.likesLoaded && !force) return
      this.likesLoading = true
      try {
        const r = await api.myLikes()
        if (r && (r as any).ok !== false) {
          this._setLikesFromResult(r || {})
          this.likesLoaded = true
        }
      } catch (e: any) {
        if (e?.status === 401 || e?.code === 'NOT_LOGGED_IN' || e?.code === 'LOGIN_EXPIRED') {
          this.applySession({ loggedIn: false, user: null })
        }
      } finally {
        this.likesLoading = false
      }
    },
    async toggleLike(track: Track): Promise<{ ok: boolean; liked: boolean; message?: string }> {
      if (!this.loggedIn) return { ok: false, liked: false, message: 'NOT_LOGGED_IN' }
      if (!track || !track.hash) return { ok: false, liked: false, message: '缺少歌曲信息' }
      const key = String(track.hash).toUpperCase()
      if (this.isLikeBusy(track)) return { ok: false, liked: this.isLiked(track), message: '正在处理中' }
      const wasLiked = this.isLiked(track)
      const next = !wasLiked
      this.likeBusy.push(key)
      // 乐观更新
      if (next) {
        if (!this.likedHashes.includes(key)) this.likedHashes.push(key)
        if (track.mixId && !this.likedMixIds.includes(String(track.mixId))) this.likedMixIds.push(String(track.mixId))
      } else {
        this.likedHashes = this.likedHashes.filter((h) => h !== key)
        this.likedMixIds = this.likedMixIds.filter((m) => String(m) !== String(track.mixId || ''))
      }
      const likePl = this.likePlaylist
      if (likePl) likePl.songCount = Math.max(0, Number(likePl.songCount || 0) + (next ? 1 : -1))
      try {
        const fileIdHint = track.fileId || this.likeFileMap[key] || (track.mixId ? this.likeFileMap['M:' + track.mixId] : '') || ''
        const r = await api.setLike(track, next, fileIdHint)
        if (r.ok) {
          if (r.liked !== undefined && Boolean(r.liked) !== next) {
            // 服务端返回状态和预期不一致时以服务端为准重新拉一次
            this.loadLikes(true)
          }
          return { ok: true, liked: r.liked === undefined ? next : Boolean(r.liked), message: r.message }
        }
        // 失败回滚
        if (next) {
          this.likedHashes = this.likedHashes.filter((h) => h !== key)
          this.likedMixIds = this.likedMixIds.filter((m) => String(m) !== String(track.mixId || ''))
        } else {
          if (!this.likedHashes.includes(key)) this.likedHashes.push(key)
          if (track.mixId && !this.likedMixIds.includes(String(track.mixId))) this.likedMixIds.push(String(track.mixId))
        }
        if (likePl) likePl.songCount = Math.max(0, Number(likePl.songCount || 0) + (next ? -1 : 1))
        if (r.code === 'NOT_LOGGED_IN' || r.code === 'LOGIN_EXPIRED') {
          this.applySession({ loggedIn: false, user: null })
          return { ok: false, liked: wasLiked, message: '登录已过期，请重新登录' }
        }
        return { ok: false, liked: wasLiked, message: r.message || (next ? '喜欢失败，请稍后再试' : '取消喜欢失败，请稍后再试') }
      } catch (e: any) {
        if (next) {
          this.likedHashes = this.likedHashes.filter((h) => h !== key)
          this.likedMixIds = this.likedMixIds.filter((m) => String(m) !== String(track.mixId || ''))
        } else {
          if (!this.likedHashes.includes(key)) this.likedHashes.push(key)
          if (track.mixId && !this.likedMixIds.includes(String(track.mixId))) this.likedMixIds.push(String(track.mixId))
        }
        if (likePl) likePl.songCount = Math.max(0, Number(likePl.songCount || 0) + (next ? -1 : 1))
        if (e?.status === 401 || e?.code === 'LOGIN_EXPIRED') {
          this.applySession({ loggedIn: false, user: null })
          return { ok: false, liked: wasLiked, message: '登录已过期，请重新登录' }
        }
        return { ok: false, liked: wasLiked, message: e?.message || (next ? '喜欢失败，请稍后再试' : '取消喜欢失败，请稍后再试') }
      } finally {
        this.likeBusy = this.likeBusy.filter((h) => h !== key)
      }
    },
    async loadMe(force = false) {
      if (!this.loggedIn) return
      if (this.meLoading) return
      if (this.me && !force) return
      this.meLoading = true
      this.meError = ''
      try {
        const r = await api.meProfile()
        if (r && r.ok) {
          this.me = r
          if (r.profile && this.user) {
            this.user = { ...this.user, ...r.profile }
          }
        }
      } catch (e: any) {
        this.meError = e?.message || '加载个人资料失败'
        if (e?.status === 401 || e?.code === 'NOT_LOGGED_IN' || e?.code === 'LOGIN_EXPIRED') {
          this.applySession({ loggedIn: false, user: null })
        }
      } finally {
        this.meLoading = false
      }
      this.maybeAutoClaimVip()
    },
    async maybeAutoClaimVip(force = false) {
      const ui = useUiStore()
      if (!this.loggedIn || !this.user?.userid) return
      if (!ui.settings.autoClaimVip && !force) return
      const uid = String(this.user.userid)
      const day = beijingDay()
      const prev = readJSON<{ uid: string; day: string; ok: boolean; message: string; at: number } | null>(VIP_AUTO_CLAIM_KEY, null)
      if (prev && prev.uid === uid && prev.day === day) {
        this.vipAutoClaim = prev
        if (!force) return
      }
      if (this.vipClaiming) return
      this.vipClaiming = true
      try {
        const r = await api.claimVip()
        const rec = { uid, day: r.day || day, ok: Boolean(r.ok), message: r.message || (r.ok ? '已领取今日概念版 VIP' : '领取失败'), at: Date.now() }
        writeJSON(VIP_AUTO_CLAIM_KEY, rec)
        this.vipAutoClaim = rec
        if (r.ok) {
          ui.toast('已自动领取今日概念版 VIP', 'success', 3000)
          this.loadMe(true)
        }
      } catch (e: any) {
        const rec = { uid, day, ok: false, message: e?.message || '自动领取失败', at: Date.now() }
        writeJSON(VIP_AUTO_CLAIM_KEY, rec)
        this.vipAutoClaim = rec
      } finally {
        this.vipClaiming = false
      }
    },
    async renamePlaylist(listid: string, name: string) {
      const r = await api.renamePlaylist(listid, name)
      if (r.ok) {
        const p = this.playlists.find((x) => String(x.listid || x.id) === String(listid))
        if (p && r.name) p.name = r.name
      }
      return r
    },
    async deletePlaylist(listid: string, type: 0 | 1) {
      const r = await api.deletePlaylist(listid, type)
      if (r.ok) this.playlists = this.playlists.filter((x) => String(x.listid || x.id) !== String(listid))
      return r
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