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
  fileId?: string
  source?: 'kugou' | 'local'
  localId?: number | string
  filePath?: string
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
  expectedSha256?: string
  existing?: { fileName: string; size: number; path: string; version?: string } | null
}

export interface UpdateDownloadState {
  status: 'idle' | 'downloading' | 'done' | 'error'
  phase?: string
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
  threads?: number
  activeThreads?: number
  chunks?: Array<{ index: number; total: number; received: number; done: boolean }>
  sha256?: string
  expectedSha256?: string
  verified?: boolean
  staged?: boolean
  stagingDir?: string
  appRoot?: string
  fileCount?: number
  extractError?: string
  startedAt?: number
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

export interface RadioScene {
  key: string
  id: string
  name: string
  tagid: string
  icon: string
  homeIcon: string
}

export interface RadioSongsResult {
  ok: boolean
  kind: 'scene' | 'normal' | 'small'
  mode?: string
  tagid?: string
  scene?: { name: string; tagid: string; icon: string } | null
  title?: string
  curMark?: string | number
  remain?: number | null
  tracks: Track[]
  isEnd?: boolean
  timestamp?: number
}

export interface VipInfo {
  isVip: boolean
  label: string
  subLabel?: string
  level?: number | null
  score?: number | null
  expireAt?: number | null
  concept?: {
    active: boolean
    paid: boolean
    productType: string
    label: string
    tag: string
    level?: number | null
    score?: number | null
    expireAt?: number | null
    year?: boolean
    quota?: number | null
  } | null
  main?: {
    active: boolean
    paid: boolean
    brand?: string
    label: string
    level?: number | null
    score?: number | null
    expireAt?: number | null
    year?: boolean
    userType?: number
    rawType?: string
  } | null
  mainList?: any[]
  busiList?: any[]
  sourceOk?: boolean
}

export interface GradeInfo {
  ok: boolean
  p_grade?: number | null
  p_current_point?: number | null
  p_grade_point?: number | null
  p_next_grade?: number | null
  p_next_grade_point?: number | null
  d_sec?: number | null
  duration?: number | null
}

export interface MedalItem {
  id: string
  name: string
  levelAlias?: string
  type?: string
  icon: string
  bigPic?: string
  desc?: string
  expire?: string
  h5Url?: string
  isNew?: boolean
}

export interface MeProfileData {
  ok: boolean
  profile: UserProfile & {
    gender?: number | null
    city?: string
    age?: number | null
    fans?: number | null
    follows?: number | null
    songCount?: number | null
    playlistCount?: number | null
  }
  vip: VipInfo
  grade: GradeInfo
  medals: { total: number; received: number; list: MedalItem[]; ok: boolean }
  refreshedAt: number
}

export interface MyLikesResult {
  ok: boolean
  listid: string
  name: string
  total: number
  items: Array<{ hash: string; mixId: string; fileId?: string; name: string; artist: string }>
  hashes: string[]
  fileMap: Record<string, string>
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
  collectCount: (mixId: string) => request<{ ok: boolean; count: number; countText: string }>('/track/collect-count', { query: { mixId } }),
  myLikes: () => request<MyLikesResult>('/me/likes'),
  setLike: (track: Track, liked: boolean, fileId?: string) =>
    request<{ ok: boolean; liked?: boolean; listid?: string; name?: string; message?: string; code?: string }>('/me/likes', {
      method: 'POST',
      body: { track: { hash: track.hash, name: track.name, albumId: track.albumId, mixId: track.mixId, fileId: track.fileId || fileId || '' }, liked, fileId: fileId || track.fileId || '' },
    }),
  createPlaylist: (name: string, isPri = false) =>
    request<{ ok: boolean; listid?: string; name?: string; message?: string; code?: string }>('/me/playlists/create', {
      method: 'POST',
      body: { name, isPri },
    }),
  meProfile: () => request<MeProfileData>('/me/profile'),
  radioScenes: () => request<{ ok: boolean; scenes: RadioScene[]; cached?: boolean }>('/radio/scenes'),
  radioSceneSongs: (tagid: string, pagesize = 8) => request<RadioSongsResult>('/radio/songs', { query: { tagid, pagesize } }),
  radioSongs: (mode: 'normal' | 'small' = 'normal', extra: Record<string, string | number> = {}) =>
    request<RadioSongsResult>('/radio/radio', { query: { mode, action: 'login', ...extra } }),

  updateRoutes: () => request<{ ok: boolean; repo: string; currentVersion: string; routes: UpdateRoute[] }>('/update/routes'),
  updateProbe: (ids?: string[]) => request<{ ok: boolean; routes: UpdateProbe[] }>('/update/probe', { query: { ids: ids?.join(',') } }),
  updateCheck: (route = 'auto') => request<UpdateRelease>('/update/check', { query: { route } }),
  updateDownload: (route = 'auto', force = false, threads = 8) =>
    request<{ ok: boolean; message?: string; code?: string; state?: UpdateDownloadState; version?: string; route?: UpdateRoute; cached?: boolean }>('/update/download', {
      method: 'POST',
      body: { route, force, threads },
    }),
  updateStatus: () => request<{ ok: boolean; state: UpdateDownloadState }>('/update/download/status'),
  updatePrepare: () => request<{ ok: boolean; message?: string; state?: UpdateDownloadState }>('/update/prepare', { method: 'POST', body: {} }),
  openUpdateFolder: () => request<{ ok: boolean; message?: string }>('/update/open-folder', { method: 'POST' }),

  renamePlaylist: (listid: string, name: string) =>
    request<{ ok: boolean; listid?: string; name?: string; message?: string; code?: string }>('/me/playlists/rename', {
      method: 'POST',
      body: { listid, name },
    }),
  deletePlaylist: (listid: string, type: 0 | 1) =>
    request<{ ok: boolean; message?: string; code?: string }>('/me/playlists/delete', {
      method: 'POST',
      body: { listid, type },
    }),
  removePlaylistTrack: (listid: string, fileId: string) =>
    request<{ ok: boolean; message?: string; code?: string }>('/me/playlists/tracks/remove', {
      method: 'POST',
      body: { listid, fileId },
    }),

  localAccounts: () => request<{ ok: boolean; accounts: LocalAccount[]; db: LocalDbInfo; currentUid: string; appDataDir: string }>('/local/accounts'),
  removeLocalAccount: (uid: string) =>
    request<{ ok: boolean; message?: string }>(`/local/accounts/${encodeURIComponent(uid)}`, { method: 'DELETE' }),
  localSettings: () => request<{ ok: boolean; settings: Record<string, any>; db: LocalDbInfo }>('/local/settings'),
  saveLocalSetting: (key: string, value: any) =>
    request<{ ok: boolean }>('/local/settings', { method: 'POST', body: { key, value } }),

  localTracks: () => request<{ ok: boolean; tracks: LocalTrack[]; total: number; db?: LocalDbInfo }>('/local/tracks'),
  scanLocalFolder: (folder: string) =>
    request<LocalScanResult>('/local/scan', { method: 'POST', body: { folder } }),
  deleteLocalTrack: (id: number | string) =>
    request<{ ok: boolean; message?: string }>(`/local/tracks/${encodeURIComponent(String(id))}`, { method: 'DELETE' }),
  localStreamUrl: (id: number | string) => `/api/local/stream/${encodeURIComponent(String(id))}`,

  statsPlay: (track: Track) =>
    request<{ ok: boolean; id?: number }>('/stats/play', {
      method: 'POST',
      body: {
        track: {
          hash: track.hash,
          name: track.name,
          artist: track.artist,
          album: track.album,
          cover: track.cover,
          duration: track.duration,
          source: track.source || 'kugou',
        },
      },
    }),
  statsListen: (id: number, seconds: number) =>
    request<{ ok: boolean }>('/stats/listen', { method: 'POST', body: { id, seconds } }),
  statsOverview: () => request<StatsOverview>('/stats/overview'),
  clearStats: () => request<{ ok: boolean; message?: string }>('/stats', { method: 'DELETE' }),
}

export interface LocalDbInfo {
  path: string
  dataDir: string
  size: number
  counts: { accounts: number; playEvents: number; localTracks: number; settings: number }
}

export interface LocalAccount {
  uid: string
  nickname: string
  avatar: string
  level?: number | null
  vipLabel?: string
  isCurrent?: boolean
  createdAt?: number
  updatedAt?: number
}

export interface LocalTrack {
  id: number
  path: string
  folder: string
  name: string
  artist: string
  album: string
  ext: string
  duration: number
  size: number
  mtime: number
  addedAt: number
}

export interface LocalScanResult {
  ok: boolean
  message?: string
  folder?: string
  added?: number
  updated?: number
  scanned?: number
  skipped?: number
  total?: number
  removed?: number
  truncated?: boolean
  error?: string
}

export interface StatsDay {
  key: string
  label: string
  sec: number
  plays: number
}

export interface StatsOverview {
  ok: boolean
  totals: { plays: number; sec: number }
  today: { plays: number; sec: number }
  week: { plays: number; sec: number }
  days: StatsDay[]
  topArtists: Array<{ name: string; sec: number; plays: number }>
  topTracks: Array<{ hash: string; name: string; artist: string; cover?: string; sec: number; plays: number }>
  recent: Array<{ id: number; hash: string; name: string; artist: string; cover?: string; listenedSec: number; duration: number; source?: string; startedAt: number }>
  localCount: number
  generatedAt: number
}
