'use strict';

/**
 * Kugou Lite Player 本地服务端
 * - 托管前端静态文件
 * - 自动拉起并守护内置的 KuGouMusicApi（platform=lite，即酷狗概念版接口）
 * - 管理登录态（扫码/手机号）、设备 dfid、本地会话持久化
 * - 把酷狗原始返回规整成前端好用的数据模型
 */

const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const express = require('express');

const ROOT = path.resolve(__dirname, '..');
const API_DIR = path.join(__dirname, 'kugou-api');
const DIST_DIR = path.join(ROOT, 'dist');
const DATA_DIR = process.env.KG_DATA_DIR || path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || 5088);
const HOST = '127.0.0.1';
const API_VERSION = '1.6.3';
const APP_VERSION = (() => { try { return require('../package.json').version || '1.2.0'; } catch { return '1.2.0'; } })();
const UPDATE_REPO = process.env.KG_UPDATE_REPO || 'dawgnation1986/kugou-lite-player';
const SESSION_FILE = path.join(DATA_DIR, 'session.json');

fs.mkdirSync(DATA_DIR, { recursive: true });

const QUALITY_CHAIN = ['128', '320', 'flac', 'high'];
const QUALITY_LABEL = { 128: '标准', 320: '高品', flac: 'FLAC', high: 'Hi-Res' };
const AUTH_COOKIE_KEYS = ['token', 'userid', 't1', 'vip_type', 'vip_token'];

let shuttingDown = false;
let apiPort = 0;
let apiProc = null;
let apiReady = false;
let apiStarting = null;
let apiFailures = 0;
let lastApiError = '';

function log(...args) {
  console.log('[server]', ...args);
}
function logErr(...args) {
  console.error('[server]', ...args);
}

function randomDev() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 10 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

function loadSession() {
  try {
    const raw = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));
    return {
      guid: raw.guid || crypto.randomUUID(),
      dev: raw.dev || randomDev(),
      dfid: raw.dfid || '',
      token: raw.token || '',
      userid: raw.userid ? String(raw.userid) : '',
      cookies: raw.cookies && typeof raw.cookies === 'object' ? raw.cookies : {},
      profile: raw.profile || null,
    };
  } catch {
    return { guid: crypto.randomUUID(), dev: randomDev(), dfid: '', token: '', userid: '', cookies: {}, profile: null };
  }
}

let session = loadSession();
let saveTimer = null;

function saveSessionNow() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  try {
    const tmp = SESSION_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(session, null, 2));
    fs.renameSync(tmp, SESSION_FILE);
  } catch (e) {
    logErr('保存会话失败:', e.message);
  }
}
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const tmp = SESSION_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(session, null, 2));
      fs.renameSync(tmp, SESSION_FILE);
    } catch (e) {
      logErr('保存会话失败:', e.message);
    }
  }, 150);
}

function isLoggedIn() {
  return Boolean(session.token && session.userid && session.userid !== '0');
}

function clearAuth() {
  session.token = '';
  session.userid = '';
  session.profile = null;
  for (const k of AUTH_COOKIE_KEYS) delete session.cookies[k];
  saveSessionNow();
}

function cookieHeader() {
  const jar = { ...session.cookies };
  if (session.dfid) jar.dfid = session.dfid;
  if (isLoggedIn()) {
    jar.token = session.token;
    jar.userid = String(session.userid);
  }
  return Object.entries(jar)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function absorbCookies(setCookies, body) {
  let changed = false;
  for (const sc of setCookies || []) {
    const first = String(sc).split(';')[0];
    const idx = first.indexOf('=');
    if (idx < 1) continue;
    const key = first.slice(0, idx).trim();
    let val = first.slice(idx + 1).trim();
    try {
      val = decodeURIComponent(val);
    } catch {}
    if (!val) continue;
    if (key === 'dfid') {
      if (session.dfid !== val) {
        session.dfid = val;
        changed = true;
      }
    } else if (key === 'token') {
      if (session.token !== val) {
        session.token = val;
        changed = true;
      }
    } else if (key === 'userid') {
      if (val !== '0' && session.userid !== String(val)) {
        session.userid = String(val);
        changed = true;
      }
    } else if (AUTH_COOKIE_KEYS.includes(key)) {
      if (session.cookies[key] !== val) {
        session.cookies[key] = val;
        changed = true;
      }
    }
  }
  const d = body && body.data;
  if (d && typeof d === 'object' && !Array.isArray(d)) {
    if (d.dfid && session.dfid !== String(d.dfid)) {
      session.dfid = String(d.dfid);
      changed = true;
    }
    if (d.token && (d.userid || session.userid)) {
      if (session.token !== String(d.token)) {
        session.token = String(d.token);
        changed = true;
      }
      if (d.userid && session.userid !== String(d.userid)) {
        session.userid = String(d.userid);
        changed = true;
      }
    }
  }
  if (changed) {
    if (isLoggedIn()) session.profile = null;
    scheduleSave();
  }
}

// ---------------------------------------------------------------------------
// KuGouMusicApi 子进程管理
// ---------------------------------------------------------------------------

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function waitForPort(port, timeoutMs = 25000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const sock = net.connect({ port, host: '127.0.0.1' });
      let settled = false;
      sock.once('connect', () => {
        settled = true;
        sock.destroy();
        resolve();
      });
      sock.once('error', () => {
        if (settled) return;
        sock.destroy();
        if (Date.now() - startedAt > timeoutMs) reject(new Error('启动 KuGouMusicApi 超时'));
        else setTimeout(tryOnce, 150);
      });
    };
    tryOnce();
  });
}

async function kgRaw(apiPath, { method = 'GET', query, body, timeout = 20000, fresh = false, form = false, headers = {} } = {}) {
  if (!apiPort) throw new Error('酷狗接口服务尚未就绪');
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query || {})) {
    if (v === undefined || v === null || v === '') continue;
    qs.set(k, String(v));
  }
  if (fresh && !qs.has('timestamp')) qs.set('timestamp', String(Date.now()));
  const url = `http://127.0.0.1:${apiPort}${apiPath}${qs.toString() ? '?' + qs.toString() : ''}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const init = { method: method.toUpperCase(), headers: { Accept: 'application/json', ...headers }, signal: controller.signal };
  const ck = cookieHeader();
  if (ck) init.headers.Cookie = ck;
  if (body !== undefined && init.method !== 'GET' && init.method !== 'HEAD') {
    if (form) {
      init.headers['Content-Type'] = 'application/x-www-form-urlencoded';
      init.body = new URLSearchParams(body).toString();
    } else {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
  }
  try {
    const res = await fetch(url, init);
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = { status: 0, error_code: -1, error_msg: text.slice(0, 300) || `HTTP ${res.status}` };
    }
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    absorbCookies(setCookies, json);
    return { httpStatus: res.status, body: json };
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('酷狗接口响应超时，请稍后重试');
    throw new Error('酷狗接口服务不可用，请稍后重试');
  } finally {
    clearTimeout(timer);
  }
}

async function launchApi() {
  if (apiReady && apiProc) return;
  if (apiStarting) return apiStarting;
  apiStarting = (async () => {
    lastApiError = '';
    const port = await getFreePort();
    const env = {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      platform: 'lite',
      KUGOU_API_GUID: session.guid,
      KUGOU_API_DEV: session.dev,
      NODE_ENV: 'production',
    };
    delete env.KG_DATA_DIR;
    delete env.PORT_WEB;
    if (process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1';
    const proc = spawn(process.execPath, [path.join(API_DIR, 'app.js')], {
      cwd: API_DIR,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    apiProc = proc;
    const startedAt = Date.now();
    proc.stdout.on('data', (d) => {
      const s = String(d).trim();
      if (s && process.env.KG_VERBOSE) log('[kgapi]', s);
    });
    proc.stderr.on('data', (d) => {
      const s = String(d).trim();
      if (s) logErr('[kgapi]', s.slice(0, 600));
    });
    proc.on('error', (e) => {
      lastApiError = e.message;
      logErr('无法启动 KuGouMusicApi 子进程:', e.message);
    });
    proc.on('exit', (code, signal) => {
      if (apiProc === proc) {
        apiProc = null;
        apiReady = false;
        apiPort = 0;
      }
      if (shuttingDown) return;
      const lived = Date.now() - startedAt;
      if (lived > 60000 && code !== 0) apiFailures = 0;
      apiFailures += 1;
      logErr(`KuGouMusicApi 退出 (code=${code}, signal=${signal})，${apiFailures <= 8 ? '即将自动重启' : '已达重启上限'}`);
      if (apiFailures <= 8) {
        setTimeout(() => {
          launchApi().catch((e) => logErr('重启 KuGouMusicApi 失败:', e.message));
        }, 500);
      }
    });
    await waitForPort(port, 30000);
    if (apiProc !== proc) throw new Error('KuGouMusicApi 进程启动后立即退出');
    apiPort = port;
    apiReady = true;
    apiFailures = 0;
    log(`KuGouMusicApi 已就绪 127.0.0.1:${port}（platform=lite，接口版本 ${API_VERSION}）`);
    try {
      const { body } = await kgRaw('/register/dev', { fresh: true });
      if (body && body.data && body.data.dfid) {
        session.dfid = String(body.data.dfid);
        saveSessionNow();
      }
    } catch (e) {
      logErr('初始化设备 dfid 失败:', e.message);
    }
  })();
  try {
    await apiStarting;
  } catch (e) {
    apiReady = false;
    lastApiError = e.message;
    logErr('KuGouMusicApi 启动失败:', e.message);
    throw e;
  } finally {
    apiStarting = null;
  }
}

async function ensureApi() {
  if (apiReady && apiProc) return;
  if (apiStarting) {
    await apiStarting;
    if (apiReady) return;
  }
  await launchApi();
  if (!apiReady) throw new Error(lastApiError || '酷狗接口服务未就绪');
}

async function ensureDevice() {
  if (session.dfid) return;
  try {
    const { body } = await kgRaw('/register/dev', { fresh: true });
    if (body && body.data && body.data.dfid) {
      session.dfid = String(body.data.dfid);
      saveSessionNow();
    }
  } catch {}
}

// ---------------------------------------------------------------------------
// 数据规整
// ---------------------------------------------------------------------------

function fixImg(u, size = 480) {
  if (!u) return '';
  let s = String(u).trim();
  if (!s) return '';
  s = s.replace('{size}', String(size));
  if (s.startsWith('//')) s = 'https:' + s;
  s = s.replace(/^http:\/\//i, 'https://');
  return s;
}

function errMsgOf(body, fallback = '请求失败') {
  if (!body || typeof body !== 'object') return fallback;
  let m = body.data && body.data.data ? body.data.data : body.data && body.data.info ? body.data.info : '';
  if (!m) m = body.error_msg || body.errmsg || body.message || body.error || body.msg || '';
  if (!m && typeof body.data === 'string') m = body.data;
  if (typeof m !== 'string' || !m.trim()) return fallback;
  return m.trim().replace(/^请求失败[：:]\s*/, '');
}

function isLoginExpired(body) {
  const code = Number(body && body.error_code);
  return code === 20017 || code === 20018;
}

function normTrack(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const audio = raw.audio_info || {};
  const album = raw.album_info || raw.albuminfo || {};
  const base = raw.base || {};
  const trans = raw.trans_param || audio.trans_param || {};
  const hash = String(raw.hash || audio.hash || audio.hash_128 || raw.hash_128 || raw.FileHash || raw.filehash || '').trim();
  if (!hash) return null;

  let name = String(raw.songname || raw.SongName || raw.audio_name || raw.name || raw.filename || raw.FileName || raw.song_name || raw.title || base.audio_name || audio.audio_name || '').trim();
  let artist = String(raw.author_name || raw.SingerName || raw.singername || raw.singer || base.author_name || audio.author_name || '').trim();

  if (Array.isArray(raw.singerinfo) && raw.singerinfo.length) {
    artist = raw.singerinfo.map((s) => s && (s.name || s.singer_name)).filter(Boolean).join(' / ') || artist;
  }
  if (Array.isArray(raw.authors) && raw.authors.length) {
    artist = raw.authors.map((s) => s && (s.author_name || s.name)).filter(Boolean).join(' / ') || artist;
  }
  if (Array.isArray(raw.singers) && raw.singers.length) {
    artist = raw.singers.map((s) => s && (s.name || s.singer_name)).filter(Boolean).join(' / ') || artist;
  }

  // 歌单 / 搜索接口里常见 “歌手 - 歌名” 拼接
  if (!raw.songname && !raw.SongName && name.includes(' - ')) {
    const idx = name.indexOf(' - ');
    const maybeArtist = name.slice(0, idx).trim();
    const maybeName = name.slice(idx + 3).trim();
    if (maybeArtist && maybeName) {
      if (!artist) artist = maybeArtist;
      name = maybeName;
    }
  }
  if (!name) name = String(raw.OriSongName || raw.ori_audio_name || '未知歌曲').trim();

  const albumName = String(raw.album_name || raw.AlbumName || album.name || album.album_name || raw.albumname || '').trim();
  const cover = fixImg(
    raw.cover || raw.sizable_cover || raw.Image || album.sizable_cover || album.cover || album.img || trans.union_cover || raw.cover_pic || '',
    480
  );

  let duration = raw.timelen ?? raw.timelength ?? raw.time_length ?? raw.Duration ?? raw.duration ?? audio.timelength ?? audio.duration ?? audio.timelength_128 ?? audio.duration_128 ?? base.duration ?? 0;
  duration = Number(duration) || 0;
  if (duration > 10000) duration = Math.round(duration / 1000);

  const albumId = String(raw.album_id || raw.AlbumID || base.album_id || album.album_id || album.id || '');
  const mixId = String(raw.mixsongid || raw.album_audio_id || raw.MixSongID || base.album_audio_id || raw.album_audio_id || '');
  const privRaw = raw.privilege ?? audio.privilege_128 ?? raw.Privilege ?? raw.HQPrivilege ?? null;
  const privilege = privRaw === null || privRaw === undefined || privRaw === '' ? null : Number(privRaw);
  const vip = privilege !== null && !Number.isNaN(privilege) && privilege >= 10;
  const firstSinger = (Array.isArray(raw.singerinfo) && raw.singerinfo[0]) || (Array.isArray(raw.authors) && raw.authors[0]) || null;
  const artistId = String((firstSinger && (firstSinger.id || firstSinger.author_id)) || (Array.isArray(raw.SingerId) ? raw.SingerId[0] : '') || raw.singerid || raw.author_id || '');

  let artistName = artist || '未知歌手';
  let songName = name;
  if (raw.audio_name && raw.author_name) {
    // 原唱/翻唱信息可能带 “作者 - 歌名”
    songName = String(raw.audio_name).trim() || name;
  }
  return {
    id: hash,
    hash,
    name: songName,
    artist: artistName,
    artistId,
    album: albumName,
    albumId,
    cover,
    duration,
    vip,
    privilege,
    mixId,
  };
}

function normTracks(list, limit = 300) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    const t = normTrack(item);
    if (t) out.push(t);
    if (out.length >= limit) break;
  }
  return out;
}

function normPlaylist(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const gid = String(raw.global_collection_id || raw.list_create_gid || raw.gid || '');
  const listid = String(raw.listid ?? raw.specialid ?? raw.special_id ?? raw.list_id ?? raw.id ?? '');
  const name = String(raw.specialname || raw.name || raw.list_name || raw.title || '未命名歌单').trim();
  const cover = fixImg(raw.pic || raw.imgurl || raw.img || raw.flexible_cover || raw.cover || raw.pic_url || '', 480);
  const author = String(raw.nickname || raw.list_create_username || raw.create_username || raw.username || raw.singername || raw.author || '').trim();
  let tags = [];
  if (Array.isArray(raw.musiclib_tags)) tags = raw.musiclib_tags.map((t) => t && t.tag_name).filter(Boolean);
  else if (Array.isArray(raw.tags)) tags = raw.tags.map((t) => (typeof t === 'string' ? t : t && t.tag_name)).filter(Boolean);
  else if (typeof raw.tags === 'string') tags = raw.tags.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
  if (!tags.length && typeof raw.tag_str === 'string') tags = raw.tag_str.split(/[,，|]/).map((s) => s.trim()).filter(Boolean);
  const createUserId = String(raw.list_create_userid || raw.userid || raw.suid || raw.uid || '');
  return {
    id: gid || listid,
    gid,
    listid,
    name,
    cover,
    author,
    playCount: Number(raw.play_count ?? raw.playcount ?? raw.play_times ?? raw.total_play_count ?? 0) || 0,
    songCount: Number(raw.count ?? raw.song_count ?? raw.songcount ?? raw.per_count ?? 0) || 0,
    intro: String(raw.intro || raw.description || '').trim(),
    tags,
    createUserId,
    createListId: String(raw.list_create_listid ?? ''),
    sort: Number(raw.sort ?? 0) || 0,
    isMine: raw.is_mine === 1,
  };
}

function normRank(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.rankid ?? raw.id ?? '');
  if (!id) return null;
  return {
    id,
    name: String(raw.rankname || raw.name || '排行榜').trim(),
    cover: fixImg(raw.imgurl || raw.img_cover || raw.img_9 || raw.album_img_9 || raw.base_img || '', 360),
    playCount: Number(raw.play_times ?? raw.play_count ?? 0) || 0,
    frequency: String(raw.update_frequency || ''),
    intro: String(raw.intro || ''),
    preview: normTracks(raw.songinfo || [], 3),
  };
}

function flattenRanks(infoList) {
  const out = [];
  const seen = new Set();
  const visit = (item) => {
    if (!item || typeof item !== 'object') return;
    const r = normRank(item);
    if (r && !seen.has(r.id)) {
      seen.add(r.id);
      out.push(r);
    }
    if (Array.isArray(item.children)) item.children.forEach(visit);
  };
  (Array.isArray(infoList) ? infoList : []).forEach(visit);
  return out;
}

// 榜单前三试听曲目：/rank/list 本身不带歌曲，按需补取并缓存 10 分钟
const rankPreviewCache = new Map();

async function enrichRankPreviews(ranks, limit) {
  const targets = (Array.isArray(ranks) ? ranks : []).slice(0, Math.max(0, limit || 0));
  await Promise.allSettled(targets.map(async (r) => {
    if (!r || !r.id || (r.preview && r.preview.length)) return;
    const cached = rankPreviewCache.get(r.id);
    if (cached && Date.now() - cached.at < 10 * 60 * 1000) {
      r.preview = cached.preview;
      return;
    }
    try {
      const { body } = await kgRaw('/rank/audio', { query: { rankid: r.id, page: 1, pagesize: 3 }, fresh: true, timeout: 9000 });
      const d = (body && body.status === 1 && body.data) || {};
      const rawList = d.songlist || d.songs || d.info || [];
      const preview = normTracks(Array.isArray(rawList) ? rawList : [], 3);
      if (preview.length) {
        r.preview = preview;
        rankPreviewCache.set(r.id, { at: Date.now(), preview });
      }
    } catch {}
  }));
  return ranks;
}

async function fetchProfile(force = false) {
  if (!isLoggedIn()) return null;
  if (session.profile && !force) return session.profile;
  try {
    const { body } = await kgRaw('/user/detail', { fresh: true, timeout: 9000 });
    if (body && body.status === 1 && body.data) {
      const d = body.data;
      session.profile = {
        userid: String(d.userid || session.userid),
        nickname: String(d.nickname || d.username || '酷狗用户'),
        avatar: fixImg(d.pic || d.avatar || d.img || d.avatar_url || '', 200),
        signature: String(d.descri || d.signature || ''),
        level: d.p_grade ?? d.level ?? null,
        vipType: d.vip_type ?? null,
        bgPic: fixImg(d.bg_pic || '', 900),
      };
      scheduleSave();
      return session.profile;
    }
    if (isLoginExpired(body)) clearAuth();
  } catch (e) {
    logErr('获取用户资料失败:', e.message);
  }
  if (!session.profile) {
    const tail = String(session.userid || '').slice(-4) || '0000';
    session.profile = { userid: session.userid, nickname: `酷狗用户 ${tail}`, avatar: '', signature: '', level: null, vipType: null, bgPic: '' };
  }
  return session.profile;
}

function publicSession() {
  return {
    loggedIn: isLoggedIn(),
    user: isLoggedIn() ? session.profile : null,
    hasDevice: Boolean(session.dfid),
  };
}

// ---------------------------------------------------------------------------
// HTTP 服务
// ---------------------------------------------------------------------------

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: false, limit: '4mb' }));

// 统一包装异步处理
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function bad(res, status, code, message) {
  return res.status(status).json({ ok: false, code, message });
}

app.get('/api/health', wrap(async (req, res) => {
  const started = Date.now();
  try {
    await ensureApi();
  } catch (e) {
    lastApiError = e.message;
  }
  res.json({
    ok: apiReady,
    apiReady,
    apiVersion: API_VERSION,
    version: APP_VERSION,
    platform: 'lite',
    lastApiError: apiReady ? '' : lastApiError,
    startupMs: Date.now() - started,
    time: Date.now(),
  });
}));

app.get('/api/session', wrap(async (req, res) => {
  if (isLoggedIn()) await fetchProfile();
  res.json({ ok: true, ...publicSession() });
}));

// ---- 登录 ----

app.get('/api/login/qr/new', wrap(async (req, res) => {
  await ensureApi();
  const keyRes = await kgRaw('/login/qr/key', { fresh: true });
  const key = keyRes.body && keyRes.body.data && keyRes.body.data.qrcode;
  if (!key) return bad(res, 502, 'QR_KEY_FAILED', errMsgOf(keyRes.body, '获取二维码失败'));
  const createRes = await kgRaw('/login/qr/create', { query: { key, qrimg: 1 }, fresh: true });
  const d = createRes.body && createRes.body.data;
  if (!d || !(d.base64 || d.qrimg)) return bad(res, 502, 'QR_CREATE_FAILED', errMsgOf(createRes.body, '生成二维码失败'));
  res.json({ ok: true, key, url: d.url || '', image: d.base64 || d.qrimg });
}));

app.get('/api/login/qr/check', wrap(async (req, res) => {
  const key = String(req.query.key || '');
  if (!key) return bad(res, 400, 'BAD_REQUEST', '缺少二维码 key');
  const { body } = await kgRaw('/login/qr/check', { query: { key }, fresh: true });
  if (!body || body.status !== 1) {
    const expired = Number(body && body.error_code) === 20017;
    return res.json({ ok: false, status: expired ? 0 : 1, message: errMsgOf(body, '二维码状态查询失败') });
  }
  const d = body.data || {};
  const status = Number(d.status ?? 0);
  if (status === 4) {
    if (d.token) session.token = String(d.token);
    if (d.userid) session.userid = String(d.userid);
    if (isLoggedIn()) {
      await fetchProfile(true);
      saveSessionNow();
      return res.json({ ok: true, status: 4, user: session.profile, ...publicSession() });
    }
    return res.json({ ok: false, status: 1, message: '登录信息不完整，请刷新二维码重试' });
  }
  res.json({ ok: true, status, nickname: d.nickname || '' });
}));

app.post('/api/login/cellphone/send', wrap(async (req, res) => {
  const mobile = String((req.body && req.body.mobile) || '').trim();
  if (!/^1\d{10}$/.test(mobile)) return bad(res, 400, 'BAD_MOBILE', '请输入正确的 11 位手机号');
  const { body } = await kgRaw('/captcha/sent', { query: { mobile }, fresh: true });
  if (body && body.status === 1) return res.json({ ok: true, message: '验证码已发送' });
  const message = errMsgOf(body, '验证码发送失败');
  const throttled = /频繁|稍后|上限/.test(message);
  res.status(throttled ? 429 : 400).json({ ok: false, code: 'CAPTCHA_FAILED', message });
}));

app.post('/api/login/cellphone', wrap(async (req, res) => {
  const mobile = String((req.body && req.body.mobile) || '').trim();
  const code = String((req.body && req.body.code) || '').trim();
  const userid = (req.body && req.body.userid) || '';
  if (!/^1\d{10}$/.test(mobile)) return bad(res, 400, 'BAD_MOBILE', '请输入正确的 11 位手机号');
  if (!code) return bad(res, 400, 'BAD_CODE', '请输入验证码');
  const { body } = await kgRaw('/login/cellphone', { query: { mobile, code, userid }, fresh: true, timeout: 25000 });
  if (body && body.status === 1) {
    const d = body.data || {};
    const info = d.info || d;
    if (info && info.token) session.token = String(info.token);
    if (info && info.userid) session.userid = String(info.userid);
    if (!isLoggedIn()) return bad(res, 502, 'LOGIN_INCOMPLETE', '登录成功但未拿到登录态，请重试');
    await fetchProfile(true);
    saveSessionNow();
    return res.json({ ok: true, user: session.profile, ...publicSession() });
  }
  const accounts = body && body.data && Array.isArray(body.data.info_list) ? body.data.info_list : null;
  if (accounts && accounts.length) {
    return res.json({ ok: false, code: 'MULTI_ACCOUNT', message: '该手机号绑定了多个账号，请选择要登录的账号', accounts });
  }
  res.json({ ok: false, code: 'LOGIN_FAILED', message: errMsgOf(body, '登录失败，请检查验证码') });
}));

app.post('/api/logout', wrap(async (req, res) => {
  clearAuth();
  res.json({ ok: true, ...publicSession() });
}));

// ---- 首页 / 发现 ----

app.get('/api/home', wrap(async (req, res) => {
  await ensureApi();
  const [dailyR, playlistsR, ranksR, picksR] = await Promise.allSettled([
    kgRaw('/everyday/recommend', { fresh: true }),
    kgRaw('/top/playlist', { query: { page: 1, pagesize: 15 }, fresh: true }),
    kgRaw('/rank/list', { fresh: true }),
    kgRaw('/top/card/youth', { fresh: true }),
  ]);

  let daily = { date: '', cover: '', tracks: [] };
  let picks = { title: '精选推荐', tracks: [] };
  let playlists = [];
  let ranks = [];

  if (dailyR.status === 'fulfilled' && dailyR.value.body && dailyR.value.body.status === 1) {
    const d = dailyR.value.body.data || {};
    const rawDate = String(d.creation_date || '');
    daily.date = /^\d{8}$/.test(rawDate) ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}` : '';
    daily.cover = fixImg(d.cover_img_url || '', 900);
    daily.tracks = normTracks(d.song_list || [], 60);
  }
  if (picksR.status === 'fulfilled' && picksR.value.body && picksR.value.body.status === 1) {
    const d = picksR.value.body.data || {};
    picks.title = (d.card_info && d.card_info.card_title) || '精选推荐';
    picks.tracks = normTracks(d.song_list || [], 60);
  }
  if (playlistsR.status === 'fulfilled' && playlistsR.value.body && playlistsR.value.body.status === 1) {
    const d = playlistsR.value.body.data || {};
    playlists = (d.special_list || []).map(normPlaylist).filter(Boolean);
  }
  if (ranksR.status === 'fulfilled' && ranksR.value.body && ranksR.value.body.status === 1) {
    const d = ranksR.value.body.data || {};
    ranks = flattenRanks(d.info || []);
  }
  // 每日推荐拿不到时，用精选推荐兜底
  if (!daily.tracks.length && picks.tracks.length) {
    daily.tracks = picks.tracks.slice(0, 30);
  }
  const topRanks = ranks.slice(0, 12);
  await enrichRankPreviews(topRanks, 3);

  res.json({ ok: true, daily, picks, playlists, ranks: topRanks });
}));

app.get('/api/ranks', wrap(async (req, res) => {
  await ensureApi();
  const { body } = await kgRaw('/rank/list', { fresh: true });
  if (!body || body.status !== 1) return bad(res, 502, 'UPSTREAM', errMsgOf(body, '获取排行榜失败'));
  const d = body.data || {};
  const ranks = flattenRanks(d.info || []);
  const previewCount = Math.min(20, Math.max(0, Number(req.query.preview) || 16));
  await enrichRankPreviews(ranks, previewCount);
  res.json({ ok: true, ranks });
}));

app.get('/api/ranks/:id', wrap(async (req, res) => {
  await ensureApi();
  const id = String(req.params.id);
  const page = Math.max(1, Number(req.query.page) || 1);
  const pagesize = Math.min(200, Math.max(1, Number(req.query.pagesize) || 100));
  const [audioR, infoR] = await Promise.allSettled([
    kgRaw('/rank/audio', { query: { rankid: id, page, pagesize }, fresh: true }),
    kgRaw('/rank/info', { query: { rankid: id }, fresh: true }),
  ]);
  if (audioR.status !== 'fulfilled' || !audioR.value.body || audioR.value.body.status !== 1) {
    const b = audioR.status === 'fulfilled' ? audioR.value.body : null;
    return bad(res, 502, 'UPSTREAM', errMsgOf(b, '获取排行榜歌曲失败'));
  }
  const data = audioR.value.body.data || {};
  const tracks = normTracks(data.songlist || [], pagesize);
  let info = null;
  if (infoR.status === 'fulfilled' && infoR.value.body && infoR.value.body.status === 1 && infoR.value.body.data) {
    info = normRank(infoR.value.body.data);
  }
  if (!info) info = { id, name: `排行榜 ${id}`, cover: '', playCount: 0, frequency: '', intro: '', preview: [] };
  res.json({ ok: true, info, tracks, total: Number(data.total || audioR.value.body.total || tracks.length) || tracks.length, page, pagesize });
}));

// ---- 歌单 ----

async function fetchPlaylistByGid(gid) {
  const { body } = await kgRaw('/playlist/track/all', { query: { id: gid, page: 1, pagesize: 300 }, fresh: true });
  if (!body || body.status !== 1 || !body.data) return null;
  const d = body.data;
  const rawSongs = d.songs || d.songlist || d.info || [];
  const infoRaw = d.list_info || (Array.isArray(d.info) ? d.info[0] : d.info) || null;
  return { rawSongs, infoRaw, total: Number(d.count ?? d.total ?? 0) || rawSongs.length };
}

async function fetchOwnPlaylist(listid) {
  if (!isLoggedIn()) return null;
  const { body } = await kgRaw('/playlist/track/all/new', { query: { listid, page: 1, pagesize: 300 }, fresh: true });
  if (!body || body.status !== 1 || !body.data) return null;
  const d = body.data;
  const rawSongs = d.songs || d.songlist || d.list || (d.list_info && d.list_info.songs) || (Array.isArray(d.info) ? d.info : []) || [];
  const infoRaw = d.list_info || null;
  return { rawSongs, infoRaw, total: Number(d.count ?? d.total ?? rawSongs.length) || rawSongs.length };
}

app.get('/api/playlists/:id', wrap(async (req, res) => {
  await ensureApi();
  const id = String(req.params.id || '');
  const listid = String(req.query.listid || '');
  const fallbackName = String(req.query.name || '歌单');
  let result = null;
  let lastMessage = '';

  const looksLikeGid = /^collection_/i.test(id) || /^gid_/i.test(id);
  if (looksLikeGid || (id && !listid)) {
    try {
      result = await fetchPlaylistByGid(id);
    } catch (e) {
      lastMessage = e.message;
    }
  }
  if ((!result || !result.rawSongs || !result.rawSongs.length) && listid) {
    try {
      const own = await fetchOwnPlaylist(listid);
      if (own && own.rawSongs && own.rawSongs.length) result = own;
      else if (own) result = result || own;
    } catch (e) {
      lastMessage = e.message;
    }
  }
  if (!result && listid && !isLoggedIn()) {
    return bad(res, 401, 'NOT_LOGGED_IN', '该歌单需要登录后才能读取');
  }
  if (!result && lastMessage) return bad(res, 502, 'UPSTREAM', lastMessage);
  if (!result) return bad(res, 404, 'NOT_FOUND', '歌单不存在或暂时无法读取');

  let infoRaw = result.infoRaw;
  if ((!infoRaw || !infoRaw.name) && looksLikeGid) {
    try {
      const detail = await kgRaw('/playlist/detail', { query: { ids: id }, fresh: true });
      const d0 = detail.body && detail.body.status === 1 && detail.body.data && (Array.isArray(detail.body.data) ? detail.body.data[0] : detail.body.data);
      if (d0) infoRaw = { ...(infoRaw || {}), ...d0 };
    } catch {}
  }
  const base = infoRaw && typeof infoRaw === 'object' ? infoRaw : {};
  const info = normPlaylist({ ...base, global_collection_id: base.global_collection_id || (looksLikeGid ? id : ''), name: base.name || base.specialname || fallbackName }) || {
    id,
    gid: looksLikeGid ? id : '',
    listid,
    name: fallbackName,
    cover: '',
    author: '',
    playCount: 0,
    songCount: 0,
    intro: '',
    tags: [],
  };
  if (!info.listid && listid) info.listid = listid;
  if (!info.gid && looksLikeGid) info.gid = id;
  const tracks = normTracks(result.rawSongs || [], 1000);
  res.json({ ok: true, info, tracks, total: Math.max(Number(result.total) || 0, tracks.length) });
}));

// ---- 搜索 ----

app.get('/api/search', wrap(async (req, res) => {
  await ensureApi();
  const keywords = String(req.query.keyword || req.query.keywords || '').trim();
  if (!keywords) {
    return res.json({ ok: true, type: 'song', keyword: '', total: 0, tracks: [], playlists: [], singers: [], albums: [] });
  }
  const typeMap = { song: 'song', special: 'special', singer: 'author', album: 'album' };
  const type = typeMap[String(req.query.type || '')] || 'song';
  const page = Math.max(1, Number(req.query.page) || 1);
  const pagesize = Math.min(50, Math.max(1, Number(req.query.pagesize) || 30));
  const { body } = await kgRaw('/search', {
    query: { keywords, page, pagesize, type },
    fresh: true,
    timeout: 25000,
  });
  if (!body || body.status !== 1) {
    return bad(res, 502, 'SEARCH_FAILED', errMsgOf(body, '搜索失败，请稍后再试'));
  }
  const d = body.data || {};
  const lists = Array.isArray(d.lists) ? d.lists : [];
  if (type === 'special') {
    const playlists = lists
      .map((it) => normPlaylist({ ...it, global_collection_id: it.gid || it.global_collection_id || '', pic: it.img || it.pic || '' }))
      .filter(Boolean);
    return res.json({ ok: true, type: 'special', keyword: keywords, page, pagesize, total: Number(d.total || 0) || playlists.length, playlists, tracks: [], singers: [], albums: [] });
  }
  if (type === 'author') {
    const singers = lists.map((it) => ({
      id: String(it.AuthorId || it.author_id || it.id || ''),
      name: String(it.AuthorName || it.author_name || it.name || '').trim(),
      avatar: fixImg(it.Avatar || it.sizable_avatar || it.avatar || '', 240),
      fans: Number(it.FansNum || it.fansnums || 0) || 0,
      songs: Number(it.AudioCount || it.audio_count || it.song_count || 0) || 0,
      albums: Number(it.AlbumCount || it.album_count || 0) || 0,
    })).filter((x) => x.id && x.name);
    return res.json({ ok: true, type: 'singer', keyword: keywords, page, pagesize, total: Number(d.total || 0) || singers.length, singers, tracks: [], playlists: [], albums: [] });
  }
  if (type === 'album') {
    const albums = lists.map((it) => ({
      id: String(it.albumid || it.album_id || it.id || ''),
      name: String(it.albumname || it.album_name || it.name || '').trim(),
      artist: String(it.singer || it.author_name || it.singername || '').trim() || '未知歌手',
      cover: fixImg(it.img || it.cover || it.sizable_cover || '', 320),
      songCount: Number(it.songcount || it.song_count || 0) || 0,
      publishTime: String(it.publish_time || '').trim(),
      intro: String(it.short_intro || it.intro || '').trim(),
    })).filter((x) => x.id && x.name);
    return res.json({ ok: true, type: 'album', keyword: keywords, page, pagesize, total: Number(d.total || 0) || albums.length, albums, tracks: [], playlists: [], singers: [] });
  }
  const tracks = normTracks(lists, pagesize);
  res.json({ ok: true, type: 'song', keyword: keywords, page, pagesize, total: Number(d.total || 0) || tracks.length, tracks, playlists: [], singers: [], albums: [] });
}));

// ---- 酷狗热搜 ----

app.get('/api/search/hot', wrap(async (req, res) => {
  await ensureApi();
  const { body } = await kgRaw('/search/hot', { fresh: true, timeout: 15000 });
  if (!body || body.status !== 1) return res.json({ ok: false, message: errMsgOf(body, '获取热搜失败'), items: [] });
  const list = (body.data && body.data.list) || [];
  const items = list
    .map((it) => ({ name: String(it.name || it.keywords || '').trim(), keyword: String(it.keywords || it.name || '').trim() }))
    .filter((x) => x.name)
    .slice(0, 30);
  res.json({ ok: true, items });
}));

// ---- 私人漫游 / FM ----

app.get('/api/fm', wrap(async (req, res) => {
  await ensureApi();
  const query = { _t: Date.now() };
  if (req.query.action) query.action = String(req.query.action);
  if (req.query.mode) query.mode = String(req.query.mode);
  const { body } = await kgRaw('/personal/fm', { query, fresh: true, timeout: 25000 });
  if (!body || body.status !== 1) return bad(res, 502, 'FM_FAILED', errMsgOf(body, '获取私人漫游失败，请稍后再试'));
  const d = body.data || {};
  let tracks = normTracks(d.song_list || [], 30);
  // FM 接口不给专辑名/时长：逐首补全（最多 5 首，失败则忽略）
  if (tracks.length) {
    const detail = await Promise.all(tracks.map(async (t) => {
      if (!t.hash) return t;
      try {
        const { body: sb } = await kgRaw('/search', { query: { keywords: `${t.artist} ${t.name}`.trim(), page: 1, pagesize: 3, type: 'song' }, fresh: true, timeout: 8000 });
        const list = (sb && sb.data && sb.data.lists) || [];
        const hit = list.map((x) => normTrack(x)).find((x) => x && x.hash.toLowerCase() === t.hash.toLowerCase());
        if (hit) return { ...t, album: t.album || hit.album, duration: t.duration || hit.duration, cover: t.cover || hit.cover, albumId: t.albumId || hit.albumId, artistId: t.artistId || hit.artistId, vip: hit.vip, privilege: hit.privilege, mixId: t.mixId || hit.mixId };
      } catch {}
      return t;
    }));
    tracks = detail;
  }
  res.json({ ok: true, tracks, timestamp: Date.now() });
}));

// ---- 歌曲评论 ----

app.get('/api/comments/count', wrap(async (req, res) => {
  const mixId = String(req.query.mixId || req.query.mixsongid || '').trim();
  const hash = String(req.query.hash || '').trim();
  if (!mixId && !hash) return res.json({ ok: false, count: 0 });
  await ensureApi();
  const { body } = await kgRaw('/comment/count', { query: { mixsongid: mixId || 0, hash }, fresh: true, timeout: 15000 }).catch(() => ({ body: null }));
  let count = 0;
  if (body && typeof body === 'object') {
    const direct = [body.count, body.comment_count, body.total].find((v) => typeof v === 'number' && v >= 0);
    if (direct !== undefined) count = direct;
    else {
      const nums = Object.entries(body).filter(([k]) => /^[0-9a-f]{16,}$/i.test(k)).map(([, v]) => Number(v)).filter((v) => Number.isFinite(v));
      if (nums.length) count = Math.max(...nums);
    }
  }
  res.json({ ok: true, count });
}));

app.get('/api/comments', wrap(async (req, res) => {
  const mixId = String(req.query.mixId || req.query.mixsongid || '').trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  const pagesize = Math.min(50, Math.max(1, Number(req.query.pagesize) || 20));
  if (!mixId || mixId === '0') return res.json({ ok: true, count: 0, page, maxPage: 1, list: [], message: '这首歌暂时没有评论数据' });
  await ensureApi();
  const { body } = await kgRaw('/comment/music', { query: { mixsongid: mixId, page, pagesize, show_classify: 1, show_hotword_list: 0 }, fresh: true, timeout: 25000 });
  if (!body || (body.err_code && Number(body.err_code) !== 0) || Number(body.status) === 0) {
    return bad(res, 502, 'COMMENTS_FAILED', errMsgOf(body, '获取评论失败，请稍后再试'));
  }
  const list = Array.isArray(body.list) ? body.list : [];
  const comments = list.map((it) => ({
    id: String(it.id || ''),
    content: String(it.content || '').trim(),
    time: String(it.addtime || ''),
    likes: Number(it.like && it.like.count) || 0,
    nickname: String(it.user_name || it.nickname || '酷狗用户'),
    avatar: fixImg(it.user_pic || it.avatar || '', 96),
    location: String(it.location || ''),
    replies: Number(it.reply_num || 0) || 0,
  })).filter((x) => x.content);
  const count = Number(body.count || body.combine_count || 0) || comments.length;
  const maxPage = Math.max(page, Math.ceil(count / pagesize));
  res.json({ ok: true, count, page, pagesize, maxPage, list: comments });
}));

// ---- 歌手 / 专辑 ----

app.get('/api/artists/:id', wrap(async (req, res) => {
  await ensureApi();
  const id = String(req.params.id || '').trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  const pagesize = Math.min(50, Math.max(1, Number(req.query.pagesize) || 30));
  if (!/^\d+$/.test(id)) return bad(res, 400, 'BAD_ID', '歌手 ID 不正确');
  const [detailRes, audiosRes] = await Promise.all([
    kgRaw('/artist/detail', { query: { id }, fresh: true, timeout: 20000 }).catch(() => ({ body: null })),
    kgRaw('/artist/audios', { query: { id, page, pagesize, sort: 'hot' }, fresh: true, timeout: 25000 }).catch(() => ({ body: null })),
  ]);
  const d = (detailRes.body && detailRes.body.data) || {};
  const ad = audiosRes.body || {};
  const intro = Array.isArray(d.long_intro) ? d.long_intro.map((x) => x && x.content).filter(Boolean).join('\n\n') : String(d.long_intro || '');
  const info = {
    id,
    name: String(d.author_name || d.name || '').trim() || '未知歌手',
    avatar: fixImg(d.sizable_avatar || d.avatar || '', 360),
    fans: Number(d.fansnums || d.fans_num || 0) || 0,
    albums: Number(d.album_count || 0) || 0,
    songs: Number(ad.total || d.song_count || 0) || 0,
    intro: intro.slice(0, 600),
  };
  const rawList = Array.isArray(ad.data) ? ad.data : (ad.data && ad.data.info) || (Array.isArray(ad.data && ad.data.data) ? ad.data.data : []);
  const tracks = normTracks(rawList, pagesize);
  const total = Number(ad.total || d.song_count || 0) || tracks.length;
  res.json({ ok: true, info: { ...info, songs: total }, tracks, page, pagesize, total, hasMore: page * pagesize < total });
}));

app.get('/api/albums/:id', wrap(async (req, res) => {
  await ensureApi();
  const id = String(req.params.id || '').trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  const pagesize = Math.min(50, Math.max(1, Number(req.query.pagesize) || 30));
  if (!/^\d+$/.test(id)) return bad(res, 400, 'BAD_ID', '专辑 ID 不正确');
  const [detailRes, songsRes] = await Promise.all([
    kgRaw('/album', { method: 'POST', body: { album_id: id }, fresh: true, timeout: 20000 }).catch(() => ({ body: null })),
    kgRaw('/album/songs', { method: 'POST', query: { id, page, pagesize, is_buy: '' }, fresh: true, timeout: 25000 }).catch(() => ({ body: null })),
  ]);
  const dd = detailRes.body && detailRes.body.status === 1 && Array.isArray(detailRes.body.data) ? detailRes.body.data[0] || {} : {};
  const sd = (songsRes.body && songsRes.body.data) || {};
  const rawList = Array.isArray(sd.songs) ? sd.songs : [];
  const tracks = normTracks(rawList, pagesize);
  const total = Number(sd.total || tracks.length) || tracks.length;
  const singers = Array.isArray(dd.singername) ? dd.singername : (Array.isArray(dd.authors) ? dd.authors.map((a) => a && a.author_name).filter(Boolean) : []);
  const album = {
    id,
    name: String(dd.album_name || dd.albumname || req.query.name || '未知专辑').trim(),
    artist: String(req.query.artist || (singers.length ? singers.join(' / ') : '') || '未知歌手'),
    cover: fixImg(dd.sizable_cover || dd.cover || dd.img || req.query.cover || '', 360),
    intro: String(dd.intro || '').trim().slice(0, 800),
    publishTime: String(dd.publish_time || dd.publish_date || req.query.publishTime || '').trim(),
    songCount: total,
  };
  res.json({ ok: true, album, tracks, page, pagesize, total, hasMore: page * pagesize < total });
}));

// ---- 云端更新（GitHub Release，支持自动测速选线 / 手动选线 / 直连） ----

const UPDATE_ROUTES = [
  { id: 'auto', name: '自动选择高速代理', kind: 'auto', desc: '实时测速所有线路，自动挑最快的一条' },
  { id: 'ghproxy', name: 'gh-proxy.com', kind: 'proxy', prefix: 'https://gh-proxy.com/', desc: '常用 GitHub 加速代理' },
  { id: 'ghfast', name: 'ghfast.top', kind: 'proxy', prefix: 'https://ghfast.top/', desc: '备用加速线路' },
  { id: 'ghproxy-net', name: 'ghproxy.net', kind: 'proxy', prefix: 'https://ghproxy.net/', desc: '备用加速线路' },
  { id: 'moeyy', name: 'github.moeyy.xyz', kind: 'proxy', prefix: 'https://github.moeyy.xyz/', desc: '公益加速线路' },
  { id: 'direct', name: '直连 GitHub', kind: 'direct', prefix: '', desc: '不经过代理，适合能直接访问 GitHub 的网络' },
];

let updateState = { status: 'idle', fileName: '', version: '', received: 0, total: 0, percent: 0, speed: 0, route: '', routeId: '', error: '', doneAt: 0, filePath: '' };
const UPDATE_DIR = path.join(DATA_DIR, 'updates');

function routeById(id) {
  const r = UPDATE_ROUTES.find((x) => x.id === id);
  return r && r.kind !== 'auto' ? r : null;
}
function routeUrl(route, targetUrl) {
  return route.kind === 'direct' ? targetUrl : `${route.prefix}${targetUrl}`;
}
function decodeXml(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}
function stripHtml(s) {
  return decodeXml(String(s || '').replace(/<\/(p|div|li|h\d)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim();
}
function cmpVersion(a, b) {
  const pa = String(a || '0').replace(/^v/i, '').split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^v/i, '').split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}
function normVersion(tag) {
  return String(tag || '').trim().replace(/^v/i, '');
}
function parseReleaseAtom(xml) {
  const entries = String(xml || '').match(/<entry>[\s\S]*?<\/entry>/gi) || [];
  return entries.map((entry) => {
    const pick = (re) => { const m = entry.match(re); return m ? m[1] : ''; };
    const title = decodeXml(pick(/<title[^>]*>([\s\S]*?)<\/title>/i)).trim();
    const linkM = entry.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i) || entry.match(/<link[^>]*href=["']([^"']+)["']/i);
    const link = linkM ? decodeXml(linkM[1]) : '';
    const id = decodeXml(pick(/<id>([\s\S]*?)<\/id>/i)).trim();
    let tag = '';
    const tagM = link.match(/\/releases\/tag\/([^\/?#]+)/i);
    if (tagM) tag = decodeURIComponent(tagM[1]);
    if (!tag) { const idPart = id.split('/').pop() || ''; if (/^v?\d+(?:\.\d+)*/i.test(idPart)) tag = idPart; }
    if (!tag) { const tm = title.match(/v?\d+(?:\.\d+)+/i); tag = tm ? (title.startsWith('v') ? `v${normVersion(tm[0])}` : tm[0]) : title; }
    const updated = pick(/<updated>([\s\S]*?)<\/updated>/i).trim();
    const content = stripHtml(decodeXml(pick(/<content[^>]*>([\s\S]*?)<\/content>/i))).replace(/\s+/g, ' ').trim();
    return { tag, version: normVersion(tag), title, htmlUrl: link, updated, notes: content.slice(0, 1200) };
  }).filter((e) => e.version);
}
function atomUrl() {
  return `https://github.com/${UPDATE_REPO}/releases.atom`;
}
async function probeRoute(route, timeoutMs = 6000) {
  const started = Date.now();
  try {
    const res = await fetch(routeUrl(route, atomUrl()), {
      redirect: 'follow',
      headers: { 'user-agent': 'KugouLitePlayer-Updater' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    const ok = res.ok && /<feed/i.test(text);
    return { id: route.id, name: route.name, kind: route.kind, ok, ms: Date.now() - started, status: res.status, error: ok ? '' : (res.ok ? '返回内容不是 Release 订阅' : `HTTP ${res.status}`) };
  } catch (e) {
    return { id: route.id, name: route.name, kind: route.kind, ok: false, ms: Date.now() - started, status: 0, error: (e && e.message) || '连接超时' };
  }
}
async function probeRoutes(ids) {
  const targets = UPDATE_ROUTES.filter((r) => r.kind !== 'auto' && (!ids || !ids.length || ids.includes(r.id)));
  const results = await Promise.all(targets.map((r) => probeRoute(r)));
  results.sort((a, b) => (Number(b.ok) - Number(a.ok)) || (a.ms - b.ms));
  return results;
}
function pickRouteAndProbes(results, routeId) {
  if (routeId && routeId !== 'auto') {
    const route = routeById(routeId);
    if (!route) return { route: null, probe: null };
    const probe = results.find((x) => x.id === routeId) || null;
    return { route, probe };
  }
  const best = results.find((x) => x.ok) || null;
  return { route: best ? routeById(best.id) : null, probe: best };
}
async function fetchReleaseFeed(route, timeoutMs = 12000) {
  const res = await fetch(routeUrl(route, atomUrl()), {
    redirect: 'follow',
    headers: { 'user-agent': 'KugouLitePlayer-Updater' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.status === 404) return { ok: true, empty: true, text: '' };
  if (!res.ok) throw new Error(`GitHub 返回 HTTP ${res.status}`);
  const text = await res.text();
  return { ok: true, empty: false, text };
}
async function resolveRelease(routeId = 'auto', opts = {}) {
  const mode = routeId || 'auto';
  let probes = [];
  if (opts.probe !== false) {
    probes = await probeRoutes(mode === 'auto' ? null : [mode]);
  }
  let route = mode === 'auto' ? null : routeById(mode);
  if (mode === 'auto') {
    const picked = pickRouteAndProbes(probes, 'auto');
    route = picked.route;
    if (!route) {
      // 极端兜底：都探测失败也尝试直连一次
      route = routeById('direct');
    }
  }
  if (!route) {
    return { ok: false, message: '没有可用线路，请检查网络后重试', routes: probes };
  }
  let feed;
  try {
    feed = await fetchReleaseFeed(route);
  } catch (e) {
    return { ok: false, message: `Release 获取失败（${route.name}）：${(e && e.message) || '网络错误'}`, routes: probes };
  }
  const base = {
    ok: true,
    repo: UPDATE_REPO,
    currentVersion: APP_VERSION,
    route: { id: route.id, name: route.name, kind: route.kind },
    routes: probes,
    htmlUrl: `https://github.com/${UPDATE_REPO}/releases`,
    downloadPage: `https://github.com/${UPDATE_REPO}/releases/latest`,
  };
  if (feed.empty) {
    return { ...base, hasUpdate: false, latestVersion: APP_VERSION, tag: '', assetName: '', notes: '仓库还没有发布 Release，当前使用本地构建版本。' };
  }
  const entries = parseReleaseAtom(feed.text);
  if (!entries.length) return { ...base, hasUpdate: false, latestVersion: APP_VERSION, tag: '', assetName: '', notes: 'Release 内容解析为空，请前往 GitHub 页面查看。' };
  const latest = entries[0];
  const hasUpdate = cmpVersion(latest.version, APP_VERSION) > 0;
  const assetName = `KugouLitePlayer-${latest.version}-win-x64.zip`;
  const assetUrl = latest.tag ? `https://github.com/${UPDATE_REPO}/releases/download/${encodeURIComponent(latest.tag)}/${assetName}` : '';
  const existing = assetName ? path.join(UPDATE_DIR, assetName) : '';
  if (existing && fs.existsSync(existing)) {
    try {
      const st = fs.statSync(existing);
      return { ...base, hasUpdate, latestVersion: latest.version, tag: latest.tag, title: latest.title, assetName, assetUrl, notes: latest.notes, updated: latest.updated, htmlUrl: latest.htmlUrl || base.htmlUrl, existing: { fileName: assetName, size: st.size, path: existing } };
    } catch {}
  }
  return { ...base, hasUpdate, latestVersion: latest.version, tag: latest.tag, title: latest.title, assetName, assetUrl, notes: latest.notes, updated: latest.updated, htmlUrl: latest.htmlUrl || base.htmlUrl, existing: null };
}

app.get('/api/update/routes', wrap(async (req, res) => {
  res.json({ ok: true, repo: UPDATE_REPO, currentVersion: APP_VERSION, routes: UPDATE_ROUTES.map(({ id, name, kind, desc }) => ({ id, name, kind, desc })) });
}));

app.get('/api/update/probe', wrap(async (req, res) => {
  const ids = String(req.query.ids || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (ids.includes('auto')) ids.splice(ids.indexOf('auto'), 1);
  const results = await probeRoutes(ids.length ? ids : null);
  res.json({ ok: true, routes: results });
}));

app.get('/api/update/check', wrap(async (req, res) => {
  const routeId = String(req.query.route || 'auto').trim() || 'auto';
  const r = await resolveRelease(routeId);
  if (!r.ok) return res.json({ ok: false, message: r.message, routes: r.routes || [] });
  res.json(r);
}));

async function runUpdateDownload(route, assetName, assetUrl) {
  const targetDir = UPDATE_DIR;
  fs.mkdirSync(targetDir, { recursive: true });
  const targetPath = path.join(targetDir, assetName);
  const partPath = targetPath + '.part';
  const url = routeUrl(route, assetUrl);
  const started = Date.now();
  updateState = { status: 'downloading', fileName: assetName, version: '', received: 0, total: 0, percent: 0, speed: 0, route: route.name, routeId: route.id, error: '', doneAt: 0, filePath: targetPath, startedAt: started };
  try {
    const res = await fetch(url, { redirect: 'follow', headers: { 'user-agent': 'KugouLitePlayer-Updater' }, signal: AbortSignal.timeout(30 * 60 * 1000) });
    if (!res.ok || !res.body) throw new Error(`下载线路返回 HTTP ${res.status}`);
    const total = Number(res.headers.get('content-length') || 0);
    updateState.total = total > 0 ? total : 0;
    const out = fs.createWriteStream(partPath);
    let received = 0;
    let lastTick = Date.now();
    const nodeStream = Readable.fromWeb(res.body);
    nodeStream.on('data', (chunk) => {
      received += chunk.length;
      updateState.received = received;
      if (updateState.total > 0) updateState.percent = Math.min(100, Math.round((received / updateState.total) * 1000) / 10);
      const now = Date.now();
      if (now - lastTick >= 400) {
        updateState.speed = Math.round(received / Math.max(0.2, (now - started) / 1000));
        lastTick = now;
      }
    });
    await pipeline(nodeStream, out);
    const st = fs.statSync(partPath);
    if (st.size < 1024 * 1024) throw new Error('下载的文件异常（体积过小）');
    fs.renameSync(partPath, targetPath);
    updateState = { ...updateState, status: 'done', received: st.size, total: st.size || updateState.total, percent: 100, speed: Math.round(st.size / Math.max(0.2, (Date.now() - started) / 1000)), doneAt: Date.now(), filePath: targetPath, error: '' };
    log(`更新包下载完成: ${assetName} (${st.size} bytes)`);
  } catch (e) {
    try { if (fs.existsSync(partPath)) fs.unlinkSync(partPath); } catch {}
    updateState = { ...updateState, status: 'error', error: (e && e.message) || '下载失败', doneAt: Date.now() };
  }
}

app.post('/api/update/download', wrap(async (req, res) => {
  if (updateState.status === 'downloading') {
    return res.json({ ok: false, code: 'BUSY', message: '已有下载任务正在进行，请稍等', state: updateState });
  }
  const body = req.body || {};
  const routeId = String(body.route || body.routeId || 'auto').trim() || 'auto';
  const force = Boolean(body.force);
  const info = await resolveRelease(routeId);
  if (!info.ok) return res.json({ ok: false, message: info.message, routes: info.routes || [] });
  if (!info.assetName || !info.assetUrl) {
    return res.json({ ok: false, message: '这个 Release 里没有找到 Windows 安装包（KugouLitePlayer-版本-win-x64.zip）' });
  }
  const targetDir = UPDATE_DIR;
  fs.mkdirSync(targetDir, { recursive: true });
  const targetPath = path.join(targetDir, info.assetName);
  if (!force && fs.existsSync(targetPath)) {
    try {
      const st = fs.statSync(targetPath);
      if (st.size > 1024 * 1024) {
        updateState = { status: 'done', fileName: info.assetName, version: info.latestVersion, received: st.size, total: st.size, percent: 100, speed: 0, route: info.route.name, routeId: info.route.id, error: '', doneAt: Date.now(), filePath: targetPath, cached: true };
        return res.json({ ok: true, state: updateState, version: info.latestVersion, route: info.route });
      }
    } catch {}
  }
  const route = routeById(info.route.id);
  if (!route) return res.json({ ok: false, message: '下载线路无效' });
  updateState = { status: 'downloading', fileName: info.assetName, version: info.latestVersion, received: 0, total: 0, percent: 0, speed: 0, route: route.name, routeId: route.id, error: '', doneAt: 0, filePath: targetPath, startedAt: Date.now() };
  runUpdateDownload(route, info.assetName, info.assetUrl);
  res.json({ ok: true, state: updateState, version: info.latestVersion, route: { id: route.id, name: route.name, kind: route.kind } });
}));

app.get('/api/update/download/status', wrap(async (req, res) => {
  res.json({ ok: true, state: updateState });
}));

app.post('/api/update/open-folder', wrap(async (req, res) => {
  const dir = UPDATE_DIR;
  fs.mkdirSync(dir, { recursive: true });
  const target = updateState.filePath && fs.existsSync(updateState.filePath) ? updateState.filePath : dir;
  try {
    if (process.platform === 'win32') {
      if (target !== dir) spawn('explorer.exe', ['/select,', target], { detached: true, stdio: 'ignore' }).unref();
      else spawn('explorer.exe', [dir], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', target !== dir ? ['-R', target] : [dir], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [dir], { detached: true, stdio: 'ignore' }).unref();
    }
    res.json({ ok: true, open: true });
  } catch (e) {
    res.json({ ok: false, message: (e && e.message) || '无法打开文件夹' });
  }
}));

// ---- 歌词 ----

app.get('/api/lyric', wrap(async (req, res) => {
  await ensureApi();
  const hash = String(req.query.hash || '').trim();
  const name = String(req.query.name || '').trim();
  const artist = String(req.query.artist || '').trim();
  if (!hash && !name) return bad(res, 400, 'BAD_REQUEST', '缺少歌曲信息');
  const keyword = [artist, name].filter(Boolean).join(' - ') || name;
  let candidates = [];
  try {
    const { body } = await kgRaw('/search/lyric', { query: { hash, keywords: keyword }, fresh: true });
    candidates = (body && body.candidates) || [];
  } catch {}
  if (!candidates.length && hash && name) {
    try {
      const { body } = await kgRaw('/search/lyric', { query: { hash, keywords: name }, fresh: true });
      candidates = (body && body.candidates) || [];
    } catch {}
  }
  if (!candidates.length) return res.json({ ok: false, code: 'NO_LYRIC', message: '暂时没有找到这首歌的歌词', krc: '' });
  const pick = candidates[0];
  const { body } = await kgRaw('/lyric', { query: { id: pick.id, accesskey: pick.accesskey, decode: 'true', fmt: 'krc' }, fresh: true });
  let text = '';
  if (body && body.decodeContent) text = String(body.decodeContent);
  else if (body && body.content && typeof body.content === 'string' && body.content.includes('[')) text = body.content;
  if (!text) return res.json({ ok: false, code: 'NO_LYRIC', message: '暂时没有找到这首歌的歌词', krc: '' });
  res.json({ ok: true, krc: text, fmt: body.fmt || 'krc', source: { id: pick.id, song: pick.song || name, singer: pick.singer || artist } });
}));

// ---- 播放地址 ----

function extractUrl(body) {
  if (!body || typeof body !== 'object') return '';
  const u = body.url;
  if (Array.isArray(u)) return u[0] || '';
  if (typeof u === 'string') return u;
  if (body.data && typeof body.data === 'object') {
    const d = body.data;
    const u2 = d.url;
    if (Array.isArray(u2)) return u2[0] || '';
    if (typeof u2 === 'string') return u2;
  }
  return '';
}
function extractBackups(body) {
  if (!body || typeof body !== 'object') return [];
  const b = body.backupUrl || (body.data && body.data.backupUrl);
  return Array.isArray(b) ? b.filter((x) => typeof x === 'string') : [];
}

function isTrialUrl(url) {
  return /\/p_0_\d+\//.test(url) || /[?&]_trial=/.test(url);
}

app.get('/api/song/url', wrap(async (req, res) => {
  await ensureApi();
  const hash = String(req.query.hash || '').trim();
  if (!hash) return bad(res, 400, 'BAD_REQUEST', '缺少歌曲 hash');
  const requested = QUALITY_CHAIN.includes(String(req.query.quality)) ? String(req.query.quality) : '128';
  const albumId = String(req.query.albumId || req.query.album_id || '');
  const reqMixId = String(req.query.mixId || req.query.album_audio_id || '');
  await ensureDevice();

  let mixId = reqMixId;
  let tried = 0;
  let sawVip = false;
  let lastErr = '';

  if (!isLoggedIn()) {
    // 未登录：只取 128k；部分版权歌会返回 60 秒试听片段（free_part=1）
    const { body } = await kgRaw('/song/url', {
      query: { hash, quality: '128', free_part: 1, album_id: albumId, album_audio_id: mixId, ppage_id: '356753938' },
      fresh: true,
    });
    const url = extractUrl(body);
    if (url) {
      return res.json({
        ok: true,
        url,
        backupUrl: extractBackups(body),
        quality: '128',
        qualityLabel: QUALITY_LABEL['128'],
        trial: isTrialUrl(url),
        bitrate: Number(body.bitRate || 0) || 128000,
        size: Number(body.fileSize || 0) || 0,
        ext: body.extName || 'mp3',
        timeLength: Number(body.timeLength || 0) || 0,
      });
    }
    const vip = body && (Number(body.status) === 2 || Number(body.status) === 3);
    return res.json({
      ok: false,
      code: vip ? 'VIP_REQUIRED' : 'NO_URL',
      message: vip ? '这首歌需要登录或 VIP 权益才能播放' : errMsgOf(body, '暂时无法获取播放地址'),
      status: body && body.status,
      errorCode: body && body.error_code,
    });
  }

  // 已登录：先用 /privilege/lite 拿到各音质对应的 hash，再按音质从高到低回退
  const variants = new Map();
  try {
    const { body: priv } = await kgRaw('/privilege/lite', { query: { hash }, fresh: true });
    if (priv && priv.status === 1) {
      for (const item of priv.data || []) {
        if (item && item.album_audio_id && !mixId) mixId = String(item.album_audio_id);
        const goods = [item, ...((item && item.relate_goods) || [])];
        for (const v of goods) {
          if (!v || !v.hash || !v.quality) continue;
          const q = String(v.quality);
          if (!QUALITY_CHAIN.includes(q)) continue;
          if (!variants.has(q)) variants.set(q, { quality: q, hash: String(v.hash) });
        }
      }
    }
  } catch (e) {
    lastErr = e.message;
  }

  const chain = QUALITY_CHAIN.slice(0, QUALITY_CHAIN.indexOf(requested) + 1).reverse();
  const candidates = [];
  for (const q of chain) {
    if (variants.has(q)) candidates.push(variants.get(q));
  }
  if (!variants.has(requested)) candidates.push({ quality: requested, hash });
  if (!candidates.some((c) => c.quality === '128')) candidates.push({ quality: '128', hash });

  const seen = new Set();
  for (const cand of candidates) {
    const key = `${cand.quality}:${cand.hash}`;
    if (seen.has(key)) continue;
    seen.add(key);
    tried += 1;
    try {
      const { body } = await kgRaw('/song/url', {
        query: { hash: cand.hash, quality: cand.quality, album_id: albumId, album_audio_id: mixId, ppage_id: '356753938' },
        fresh: true,
      });
      if (Number(body && body.status) === 2) {
        sawVip = true;
        if (Number(body.error_code) === 20017 || Number(body.error_code) === 20018) {
          clearAuth();
          return res.json({ ok: false, code: 'LOGIN_EXPIRED', message: '登录已过期，请重新登录' });
        }
      }
      const url = extractUrl(body);
      if (body && body.status === 1 && url && String(body.extName || '').toLowerCase() !== 'mp4') {
        return res.json({
          ok: true,
          url,
          backupUrl: extractBackups(body),
          quality: cand.quality,
          qualityLabel: QUALITY_LABEL[cand.quality] || cand.quality,
          trial: isTrialUrl(url),
          downgraded: cand.quality !== requested,
          bitrate: Number(body.bitRate || 0) || 0,
          size: Number(body.fileSize || 0) || 0,
          ext: body.extName || 'mp3',
          timeLength: Number(body.timeLength || 0) || 0,
        });
      }
      if (!url) lastErr = errMsgOf(body, lastErr);
    } catch (e) {
      lastErr = e.message;
    }
  }

  if (tried === 0) {
    // 极端兜底
    try {
      const { body } = await kgRaw('/song/url', { query: { hash, quality: '128', free_part: 1 }, fresh: true });
      const url = extractUrl(body);
      if (url) {
        return res.json({ ok: true, url, backupUrl: extractBackups(body), quality: '128', qualityLabel: QUALITY_LABEL['128'], trial: isTrialUrl(url), bitrate: Number(body.bitRate || 0), size: 0, ext: body.extName || 'mp3' });
      }
    } catch {}
  }

  res.json({
    ok: false,
    code: sawVip ? 'VIP_REQUIRED' : 'NO_URL',
    message: sawVip ? '这首歌需要 VIP 权益才能播放' : lastErr || '暂时无法获取播放地址（可能无版权或已下架）',
  });
}));

// ---- 我的数据 ----

app.get('/api/me/playlists', wrap(async (req, res) => {
  if (!isLoggedIn()) return bad(res, 401, 'NOT_LOGGED_IN', '请先登录酷狗账号');
  await ensureApi();
  const { body } = await kgRaw('/user/playlist', { query: { page: 1, pagesize: 100 }, fresh: true });
  if (!body || body.status !== 1) {
    if (isLoginExpired(body)) {
      clearAuth();
      return bad(res, 401, 'LOGIN_EXPIRED', '登录已过期，请重新登录');
    }
    return bad(res, 502, 'UPSTREAM', errMsgOf(body, '获取我的歌单失败'));
  }
  const info = (body.data && (body.data.info || body.data.lists)) || [];
  const playlists = info.map(normPlaylist).filter(Boolean);
  playlists.sort((a, b) => {
    const alike = a.name === '我喜欢' ? 0 : 1;
    const blike = b.name === '我喜欢' ? 0 : 1;
    if (alike !== blike) return alike - blike;
    return a.sort - b.sort;
  });
  res.json({ ok: true, playlists });
}));

app.get('/api/me/history', wrap(async (req, res) => {
  if (!isLoggedIn()) return bad(res, 401, 'NOT_LOGGED_IN', '请先登录酷狗账号');
  await ensureApi();
  const { body } = await kgRaw('/user/history', { fresh: true, timeout: 20000 });
  if (!body || body.status !== 1) {
    if (isLoginExpired(body)) {
      clearAuth();
      return bad(res, 401, 'LOGIN_EXPIRED', '登录已过期，请重新登录');
    }
    return bad(res, 502, 'UPSTREAM', errMsgOf(body, '获取云端听歌历史失败'));
  }
  const d = body.data || {};
  const rawList = d.songs || d.lists || d.info || d.songlist || (Array.isArray(d) ? d : []) || [];
  const tracks = normTracks(rawList, 100);
  res.json({ ok: true, tracks, total: Number(d.total || tracks.length) || tracks.length });
}));

app.post('/api/me/play', wrap(async (req, res) => {
  if (!isLoggedIn()) return res.json({ ok: false, code: 'NOT_LOGGED_IN' });
  const mxid = String((req.body && req.body.mxid) || '').trim();
  if (!/^\d+$/.test(mxid) || mxid === '0') return res.json({ ok: false, code: 'BAD_MXID' });
  try {
    await ensureApi();
    const { body } = await kgRaw('/youth/playhistory/upload', { query: { mxid, pc: 1, type: 1 }, fresh: true, method: 'GET' });
    const ok = Boolean(body && (body.status === 1 || body.errcode === 0));
    res.json({ ok, syncedAt: Date.now(), message: ok ? '' : errMsgOf(body, '') });
  } catch (e) {
    res.json({ ok: false, message: e.message });
  }
}));

app.post('/api/me/playlists/tracks/add', wrap(async (req, res) => {
  if (!isLoggedIn()) return bad(res, 401, 'NOT_LOGGED_IN', '请先登录酷狗账号');
  await ensureApi();
  const listid = String((req.body && req.body.listid) || '').trim();
  const track = (req.body && req.body.track) || {};
  if (!listid) return bad(res, 400, 'BAD_REQUEST', '缺少歌单 listid');
  if (!track.hash || !track.name) return bad(res, 400, 'BAD_REQUEST', '缺少歌曲信息');
  const dataStr = [track.name, track.hash, track.albumId || '0', track.mixId || '0'].join('|');
  const { body } = await kgRaw('/playlist/tracks/add', { query: { listid, data: dataStr }, fresh: true });
  const ok = Boolean(body && body.status === 1);
  if (!ok) return res.json({ ok: false, code: 'ADD_FAILED', message: errMsgOf(body, '添加到歌单失败') });
  res.json({ ok: true, message: '已添加到歌单' });
}));

app.get('/api/me/vip', wrap(async (req, res) => {
  if (!isLoggedIn()) return bad(res, 401, 'NOT_LOGGED_IN', '请先登录酷狗账号');
  await ensureApi();
  const { body } = await kgRaw('/youth/union/vip', { fresh: true });
  if (!body || body.status !== 1) return res.json({ ok: false, message: errMsgOf(body, '获取 VIP 状态失败') });
  const d = body.data || {};
  const pickBool = (o) => {
    for (const k of ['is_vip', 'isvip', 'vip_status', 'status']) if (o && o[k] !== undefined && typeof o[k] !== 'object') return Boolean(Number(o[k]));
    return null;
  };
  const list = d.busi_vip_list || d.vip_list || d.list || [];
  const first = Array.isArray(list) ? list[0] || {} : list;
  const isVip = pickBool(first) ?? pickBool(d);
  res.json({ ok: true, isVip, raw: d });
}));

app.post('/api/me/vip/claim', wrap(async (req, res) => {
  if (!isLoggedIn()) return bad(res, 401, 'NOT_LOGGED_IN', '请先登录酷狗账号');
  await ensureApi();
  const day = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const { body } = await kgRaw('/youth/day/vip', { query: { receive_day: day }, fresh: true, timeout: 25000 });
  const ok = Boolean(body && body.status === 1);
  res.json({ ok, day, message: ok ? '已领取今日概念版 VIP' : errMsgOf(body, '领取失败，可能今天已经领过或账号受限') });
}));

// ---- 通用透传：直接调用 KuGouMusicApi 的任意 GET 接口 ----

app.all('/api/kg/*', wrap(async (req, res) => {
  await ensureApi();
  const apiPath = '/' + req.params[0];
  const method = ['GET', 'POST'].includes(req.method) ? req.method : 'GET';
  const query = { ...req.query };
  delete query.cookie;
  const body = method === 'POST' ? req.body : undefined;
  const { body: out } = await kgRaw(apiPath, { method, query, body, fresh: query.fresh !== undefined, form: Boolean(req.is('application/x-www-form-urlencoded')) });
  res.json(out);
}));

// ---- 静态前端 ----

app.use(express.static(DIST_DIR, { index: false, maxAge: '1h' }));

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ ok: false, code: 'NOT_FOUND', message: '接口不存在' });
  }
  const indexFile = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(indexFile)) {
    return res.status(503).type('text/plain; charset=utf-8').send('前端尚未构建。请先在项目目录执行 npm run build，或开发模式 npm run dev。');
  }
  res.sendFile(indexFile);
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const message = (err && err.message) || '服务器内部错误';
  if (!res.headersSent) {
    res.status(500).json({ ok: false, code: 'SERVER_ERROR', message });
  }
});

// ---------------------------------------------------------------------------
// 启动 / 关闭
// ---------------------------------------------------------------------------

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log(`收到 ${signal}，正在关闭…`);
  if (saveTimer) saveSessionNow();
  try {
    saveSessionNow();
  } catch {}
  if (apiProc) {
    try {
      apiProc.kill();
    } catch {}
  }
  setTimeout(() => process.exit(0), 300).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('exit', () => {
  if (apiProc && !shuttingDown) {
    try {
      apiProc.kill();
    } catch {}
  }
});

const server = app.listen(PORT, HOST, () => {
  log(`Kugou Lite Player 已启动 → http://${HOST}:${PORT}`);
  launchApi().catch((e) => logErr('预热 KuGouMusicApi 失败:', e.message));
});
server.on('error', (e) => {
  logErr(`监听 ${HOST}:${PORT} 失败: ${e.message}`);
  process.exit(1);
});

module.exports = { app, server };