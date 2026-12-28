export interface Track {
  id: string
  hash: string
  name: string
  artist: string
  artistId?: string
  album: string
  albumId?: string
  cover: string
  duration: number
  vip: boolean
  privilege: number | null
  mixId: string
}

export interface Playlist {
  id: string
  gid: string
  listid: string
  name: string
  cover: string
  author: string
  playCount: number
  songCount: number
  intro: string
  tags: string[]
  createUserId: string
  createListId?: string
  sort: number
  isMine?: boolean
}

export interface Rank {
  id: string
  name: string
  cover: string
  playCount: number
  frequency: string
  intro: string
  preview: Track[]
}

export interface UserProfile {
  userid: string
  nickname: string
  avatar: string
  signature?: string
  level?: number | null
  vipType?: number | null
  bgPic?: string
}

export interface SessionInfo {
  ok?: boolean
  loggedIn: boolean
  user: UserProfile | null
  hasDevice?: boolean
}

export interface HomeData {
  ok: boolean
  daily: { date: string; cover: string; tracks: Track[] }
  picks: { title: string; tracks: Track[] }
  playlists: Playlist[]
  ranks: Rank[]
}

export type SearchType = 'song' | 'special' | 'singer' | 'album'

export interface Singer {
  id: string
  name: string
  avatar: string
  fans: number
  songs: number
  albums: number
}

export interface Album {
  id: string
  name: string
  artist: string
  cover: string
  songCount: number
  publishTime: string
  intro?: string
}

export interface SearchResult {
  ok: boolean
  type: SearchType
  keyword: string
  page: number
  pagesize: number
  total: number
  tracks: Track[]
  playlists: Playlist[]
  singers?: Singer[]
  albums?: Album[]
}

export interface ArtistInfo {
  id: string
  name: string
  avatar: string
  fans: number
  albums: number
  songs: number
  intro: string
}

export interface CommentItem {
  id: string
  content: string
  time: string
  likes: number
  nickname: string
  avatar: string
  location: string
  replies: number
}

export interface UpdateRoute {
  id: string
  name: string
  kind: 'auto' | 'proxy' | 'direct'
  desc: string
}

export interface UpdateProbe extends UpdateRoute {
  ok: boolean
  ms: number
  status: number
  error: string
}

export interface UpdateRelease {
  ok: boolean
  message?: string
  repo: string
  currentVersion: string
  latestVersion: string
  hasUpdate: boolean
  tag: string
  assetName: string
  assetUrl?: string
  notes: string
  updated?: string
  htmlUrl: string
  downloadPage?: string
  route?: { id: string; name: string; kind: string }
  routes?: UpdateProbe[]
  existing?: { fileName: string; size: number; path: string } | null
}

export interface UpdateDownloadState {
  status: 'idle' | 'downloading' | 'done' | 'error'
  fileName: string
  version: string
  received: number
  total: number
  percent: number
  speed: number
  route: string
  routeId: string
  error: string
  doneAt: number
  filePath?: string
  cached?: boolean
}

export interface SongUrlResult {
  ok: boolean
  url?: string
  backupUrl?: string[]
  quality?: string
  qualityLabel?: string
  trial?: boolean
  downgraded?: boolean
  bitrate?: number
  size?: number
  ext?: string
  timeLength?: number
  code?: string
  message?: string
}

export type Quality = '128' | '320' | 'flac' | 'high'

export class ApiError extends Error {
  code: string
  status: number
  data: any
  constructor(message: string, code = 'ERROR', status = 0, data: any = null) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.data = data
  }
}

type Query = Record<string, string | number | boolean | undefined | null>

async function request<T>(path: string, opts: { method?: string; query?: Query; body?: any; signal?: AbortSignal } = {}): Promise<T> {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(opts.query || {})) {
    if (v === undefined || v === null || v === '') continue
    qs.set(k, String(v))
  }
  const url = `/api${path}${qs.toString() ? '?' + qs.toString() : ''}`
  let res: Response
  try {
    res = await fetch(url, {
      method: opts.method || 'GET',
      headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    })
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e
    throw new ApiError('无法连接到本地服务，请确认应用服务正在运行', 'NETWORK')
  }
  let data: any = null
  try {
    data = await res.json()
  } catch {
    throw new ApiError('本地服务返回了无法解析的内容', 'BAD_RESPONSE', res.status)
  }
  if (!res.ok) {
    throw new ApiError(data?.message || `请求失败（${res.status}）`, data?.code || 'HTTP_ERROR', res.status, data)
  }
  return data as T
}

export const api = {
  health: () => request<{ ok: boolean; apiReady: boolean; apiVersion: string; version?: string; platform: string; lastApiError?: string }>('/health'),
  session: () => request<SessionInfo>('/session'),

  qrNew: () => request<{ ok: boolean; key: string; url: string; image: string; message?: string }>('/login/qr/new'),
  qrCheck: (key: string) =>
    request<{ ok: boolean; status: number; nickname?: string; user?: UserProfile; loggedIn?: boolean; message?: string }>('/login/qr/check', {
      query: { key },
    }),
  sendCaptcha: (mobile: string) => request<{ ok: boolean; message: string }>('/login/cellphone/send', { method: 'POST', body: { mobile } }),
  cellphoneLogin: (payload: { mobile: string; code: string; userid?: string }) =>
    request<{ ok: boolean; code?: string; message?: string; user?: UserProfile; loggedIn?: boolean; accounts?: Array<{ userid: string; nickname?: string }> }>(
      '/login/cellphone',
      { method: 'POST', body: payload }
    ),
  logout: () => request<SessionInfo>('/logout', { method: 'POST' }),

  home: (signal?: AbortSignal) => request<HomeData>('/home', { signal }),
  ranks: (preview = 16) => request<{ ok: boolean; ranks: Rank[] }>('/ranks', { query: { preview } }),
  rank: (id: string, page = 1, pagesize = 100) =>
    request<{ ok: boolean; info: Rank; tracks: Track[]; total: number; page: number; pagesize: number }>(`/ranks/${encodeURIComponent(id)}`, {
      query: { page, pagesize },
    }),
  playlist: (id: string, opts: { listid?: string; name?: string } = {}) =>
    request<{ ok: boolean; info: Playlist; tracks: Track[]; total: number }>(`/playlists/${encodeURIComponent(id)}`, {
      query: { listid: opts.listid, name: opts.name },
    }),
  search: (keyword: string, type: SearchType = 'song', page = 1, pagesize = 30, signal?: AbortSignal) =>
    request<SearchResult>('/search', { query: { keyword, type, page, pagesize }, signal }),
  hotSearch: () => request<{ ok: boolean; items: Array<{ name: string; keyword: string }> }>('/search/hot'),
  fm: () => request<{ ok: boolean; tracks: Track[]; timestamp?: number }>('/fm'),
  comments: (mixId: string, page = 1, pagesize = 20) =>
    request<{ ok: boolean; count: number; page: number; pagesize: number; maxPage: number; list: CommentItem[]; message?: string }>('/comments', {
      query: { mixId, page, pagesize },
    }),
  commentCount: (mixId: string, hash: string) => request<{ ok: boolean; count: number }>('/comments/count', { query: { mixId, hash } }),
  artist: (id: string, page = 1, pagesize = 30) =>
    request<{ ok: boolean; info: ArtistInfo; tracks: Track[]; total: number; page: number; pagesize: number; hasMore: boolean }>(
      `/artists/${encodeURIComponent(id)}`,
      { query: { page, pagesize } }
    ),
  album: (id: string, meta: { name?: string; artist?: string; cover?: string; publishTime?: string } = {}, page = 1, pagesize = 50) =>
    request<{ ok: boolean; album: Album; tracks: Track[]; total: number; page: number; pagesize: number; hasMore: boolean }>(
      `/albums/${encodeURIComponent(id)}`,
      { query: { name: meta.name, artist: meta.artist, cover: meta.cover, publishTime: meta.publishTime, page, pagesize } }
    ),

  lyric: (track: { hash: string; name: string; artist: string }) =>
    request<{ ok: boolean; krc?: string; fmt?: string; message?: string }>('/lyric', {
      query: { hash: track.hash, name: track.name, artist: track.artist },
    }),
  songUrl: (params: { hash: string; quality: Quality; albumId?: string; mixId?: string }) =>
    request<SongUrlResult>('/song/url', {
      query: { hash: params.hash, quality: params.quality, albumId: params.albumId, mixId: params.mixId },
    }),

  myPlaylists: () => request<{ ok: boolean; playlists: Playlist[] }>('/me/playlists'),
  myHistory: () => request<{ ok: boolean; tracks: Track[]; total: number }>('/me/history'),
  reportPlay: (mxid: string) => request<{ ok: boolean }>('/me/play', { method: 'POST', body: { mxid } }),
  addTrackToPlaylist: (listid: string, track: Track) =>
    request<{ ok: boolean; message: string }>('/me/playlists/tracks/add', {
      method: 'POST',
      body: { listid, track: { hash: track.hash, name: track.name, albumId: track.albumId, mixId: track.mixId } },
    }),
  vip: () => request<{ ok: boolean; isVip?: boolean | null; raw?: any; message?: string }>('/me/vip'),
  claimVip: () => request<{ ok: boolean; day?: string; message: string }>('/me/vip/claim', { method: 'POST' }),

  updateRoutes: () => request<{ ok: boolean; repo: string; currentVersion: string; routes: UpdateRoute[] }>('/update/routes'),
  updateProbe: (ids?: string[]) => request<{ ok: boolean; routes: UpdateProbe[] }>('/update/probe', { query: { ids: ids?.join(',') } }),
  updateCheck: (route = 'auto') => request<UpdateRelease>('/update/check', { query: { route } }),
  updateDownload: (route = 'auto', force = false) =>
    request<{ ok: boolean; message?: string; state?: UpdateDownloadState; version?: string; route?: UpdateRoute }>('/update/download', {
      method: 'POST',
      body: { route, force },
    }),
  updateStatus: () => request<{ ok: boolean; state: UpdateDownloadState }>('/update/download/status'),
  openUpdateFolder: () => request<{ ok: boolean; message?: string }>('/update/open-folder', { method: 'POST' }),
}
