'use strict';

/**
 * 本地 SQLite 数据库（node:sqlite，无原生编译依赖）
 * 存储：本地账户/登录会话、本地曲库、听歌统计、本地偏好。
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const AUDIO_EXTS = new Set(['.mp3', '.flac', '.wav', '.m4a', '.aac', '.ogg', '.opus']);
const MAX_SCAN_FILES = 6000;
const SCAN_DEPTH = 8;

let db = null;
let dbPath = '';
let dataDir = '';

function safeJson(s, fallback = null) {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
}

function init(dir) {
  if (db) return api;
  dataDir = dir;
  fs.mkdirSync(dir, { recursive: true });
  dbPath = path.join(dir, 'kugou-lite.db');
  db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA synchronous = NORMAL');
  } catch {}
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uid TEXT UNIQUE NOT NULL,
      nickname TEXT DEFAULT '',
      avatar TEXT DEFAULT '',
      level INTEGER,
      vip_label TEXT DEFAULT '',
      session_json TEXT DEFAULT '',
      is_current INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS play_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uid TEXT DEFAULT '',
      track_hash TEXT DEFAULT '',
      name TEXT DEFAULT '',
      artist TEXT DEFAULT '',
      album TEXT DEFAULT '',
      cover TEXT DEFAULT '',
      listened_sec INTEGER DEFAULT 0,
      duration INTEGER DEFAULT 0,
      source TEXT DEFAULT 'kugou',
      started_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_started ON play_events(started_at);
    CREATE INDEX IF NOT EXISTS idx_events_uid ON play_events(uid);
    CREATE TABLE IF NOT EXISTS local_tracks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      path TEXT UNIQUE NOT NULL,
      folder TEXT DEFAULT '',
      name TEXT DEFAULT '',
      artist TEXT DEFAULT '未知歌手',
      album TEXT DEFAULT '',
      ext TEXT DEFAULT '',
      duration INTEGER DEFAULT 0,
      size INTEGER DEFAULT 0,
      mtime INTEGER DEFAULT 0,
      added_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT
    );
  `);
  return api;
}

function now() {
  return Date.now();
}

// ---------------- 账户 / 会话 ----------------

function saveAccount(session) {
  if (!db) return;
  try {
    const uid = String(session.userid || '').trim();
    if (!uid || uid === '0' || !session.token) return;
    const p = session.profile || {};
    const t = now();
    const sessJson = JSON.stringify({
      guid: session.guid,
      dev: session.dev,
      dfid: session.dfid || '',
      token: session.token || '',
      userid: uid,
      cookies: session.cookies || {},
      profile: session.profile || null,
    });
    const nickname = String(p.nickname || p.username || '').trim();
    const avatar = String(p.avatar || p.pic || '').trim();
    const level = p.level ?? p.p_grade ?? null;
    const vipLabel = String(p.vipLabel || '').trim();
    db.exec('UPDATE accounts SET is_current = 0');
    const existing = db.prepare('SELECT id, nickname, avatar, level, vip_label FROM accounts WHERE uid = ?').get(uid);
    if (existing) {
      db.prepare(
        'UPDATE accounts SET nickname = ?, avatar = ?, level = ?, vip_label = ?, session_json = ?, is_current = 1, updated_at = ? WHERE uid = ?'
      ).run(
        nickname || existing.nickname || '酷狗用户',
        avatar || existing.avatar || '',
        level ?? existing.level ?? null,
        vipLabel || existing.vip_label || '',
        sessJson,
        t,
        uid
      );
    } else {
      db.prepare(
        'INSERT INTO accounts (uid, nickname, avatar, level, vip_label, session_json, is_current, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)'
      ).run(uid, nickname || '酷狗用户', avatar, level, vipLabel, sessJson, t, t);
    }
  } catch {}
}

function clearCurrentAccount() {
  if (!db) return;
  try {
    db.exec("UPDATE accounts SET is_current = 0, session_json = '', updated_at = " + now() + ' WHERE is_current = 1');
  } catch {}
}

function getCurrentAccountSession() {
  if (!db) return null;
  try {
    const row = db.prepare('SELECT session_json FROM accounts WHERE is_current = 1 AND session_json != ? ORDER BY updated_at DESC LIMIT 1').get('');
    if (!row || !row.session_json) return null;
    return safeJson(row.session_json, null);
  } catch {
    return null;
  }
}

function listAccounts() {
  if (!db) return [];
  try {
    return db
      .prepare('SELECT uid, nickname, avatar, level, vip_label, is_current, created_at, updated_at, (session_json != \'\') AS has_session FROM accounts ORDER BY is_current DESC, updated_at DESC')
      .all()
      .map((r) => ({
        uid: String(r.uid || ''),
        nickname: String(r.nickname || '酷狗用户'),
        avatar: String(r.avatar || ''),
        level: r.level ?? null,
        vipLabel: String(r.vip_label || ''),
        isCurrent: Boolean(r.is_current),
        hasSession: Boolean(r.has_session),
        createdAt: Number(r.created_at || 0),
        updatedAt: Number(r.updated_at || 0),
      }));
  } catch {
    return [];
  }
}

function removeAccount(uid) {
  if (!db) return false;
  try {
    const row = db.prepare('SELECT is_current FROM accounts WHERE uid = ?').get(String(uid));
    if (!row) return false;
    if (Number(row.is_current) === 1) return false;
    db.prepare('DELETE FROM accounts WHERE uid = ?').run(String(uid));
    return true;
  } catch {
    return false;
  }
}

// ---------------- 设置 ----------------

function getAllSettings() {
  if (!db) return {};
  try {
    const rows = db.prepare('SELECT key, value FROM settings').all();
    const out = {};
    for (const r of rows) out[r.key] = safeJson(r.value, null);
    return out;
  } catch {
    return {};
  }
}

function setSetting(key, value) {
  if (!db || !key) return false;
  try {
    db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').run(
      String(key),
      JSON.stringify(value ?? null),
      now()
    );
    return true;
  } catch {
    return false;
  }
}

// ---------------- 听歌统计 ----------------

function recordPlay(track, uid) {
  if (!db) return 0;
  try {
    const t = track && typeof track === 'object' ? track : {};
    const info = db
      .prepare('INSERT INTO play_events (uid, track_hash, name, artist, album, cover, listened_sec, duration, source, started_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)')
      .run(
        String(uid || ''),
        String(t.hash || ''),
        String(t.name || '未知歌曲').slice(0, 200),
        String(t.artist || '').slice(0, 200),
        String(t.album || '').slice(0, 200),
        String(t.cover || '').slice(0, 500),
        Math.max(0, Math.round(Number(t.duration) || 0)),
        t.source === 'local' ? 'local' : 'kugou',
        now()
      );
    return Number(info.lastInsertRowid) || 0;
  } catch {
    return 0;
  }
}

function updateListen(id, seconds) {
  if (!db || !id) return false;
  try {
    const sec = Math.max(0, Math.round(Number(seconds) || 0));
    if (!sec) return false;
    db.prepare('UPDATE play_events SET listened_sec = MAX(listened_sec, ?) WHERE id = ?').run(Math.min(sec, 86400), Number(id));
    return true;
  } catch {
    return false;
  }
}

function dayKey(ms) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${da}`;
}

function getStatsOverview() {
  if (!db) return { ok: false };
  try {
    const nowMs = now();
    const todayStart = new Date(nowMs);
    todayStart.setHours(0, 0, 0, 0);
    const todayFrom = todayStart.getTime();
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(todayFrom);
      d.setDate(d.getDate() - i);
      days.push({ key: dayKey(d.getTime()), label: i === 0 ? '今天' : `${d.getMonth() + 1}/${d.getDate()}`, sec: 0, plays: 0 });
    }
    const weekFrom = new Date(todayStart);
    weekFrom.setDate(weekFrom.getDate() - 6);
    const weekFromMs = weekFrom.getTime();

    const totals = db.prepare('SELECT COUNT(*) AS plays, COALESCE(SUM(listened_sec), 0) AS sec FROM play_events').get();
    const today = db.prepare('SELECT COUNT(*) AS plays, COALESCE(SUM(listened_sec), 0) AS sec FROM play_events WHERE started_at >= ?').get(todayFrom);
    const week = db.prepare('SELECT COUNT(*) AS plays, COALESCE(SUM(listened_sec), 0) AS sec FROM play_events WHERE started_at >= ?').get(weekFromMs);

    const dayRows = db.prepare('SELECT started_at, listened_sec FROM play_events WHERE started_at >= ? ORDER BY started_at ASC').all(weekFromMs);
    const dayMap = new Map(days.map((d) => [d.key, d]));
    for (const r of dayRows) {
      const d = dayMap.get(dayKey(Number(r.started_at)));
      if (d) {
        d.sec += Number(r.listened_sec) || 0;
        d.plays += 1;
      }
    }

    const topArtists = db
      .prepare(
        "SELECT artist AS name, COUNT(*) AS plays, COALESCE(SUM(listened_sec), 0) AS sec FROM play_events WHERE artist != '' AND artist != '未知歌手' GROUP BY artist ORDER BY plays DESC, sec DESC LIMIT 8"
      )
      .all()
      .map((r) => ({ name: String(r.name), plays: Number(r.plays) || 0, sec: Number(r.sec) || 0 }));

    const topTracks = db
      .prepare(
        'SELECT track_hash AS hash, MAX(name) AS name, MAX(artist) AS artist, MAX(cover) AS cover, MAX(source) AS source, COUNT(*) AS plays, COALESCE(SUM(listened_sec), 0) AS sec FROM play_events WHERE name != \'\' GROUP BY track_hash, name ORDER BY plays DESC, sec DESC LIMIT 8'
      )
      .all()
      .map((r) => ({ hash: String(r.hash || ''), name: String(r.name || ''), artist: String(r.artist || ''), cover: String(r.cover || ''), source: r.source === 'local' ? 'local' : 'kugou', plays: Number(r.plays) || 0, sec: Number(r.sec) || 0 }));

    const recent = db
      .prepare('SELECT id, track_hash, name, artist, cover, listened_sec, duration, source, started_at FROM play_events ORDER BY started_at DESC LIMIT 12')
      .all()
      .map((r) => ({
        id: Number(r.id),
        hash: String(r.track_hash || ''),
        name: String(r.name || ''),
        artist: String(r.artist || ''),
        cover: String(r.cover || ''),
        listenedSec: Number(r.listened_sec) || 0,
        duration: Number(r.duration) || 0,
        source: r.source === 'local' ? 'local' : 'kugou',
        startedAt: Number(r.started_at || 0),
      }));

    const localCount = Number((db.prepare('SELECT COUNT(*) AS c FROM local_tracks').get() || {}).c || 0);
    return {
      ok: true,
      totals: { plays: Number(totals.plays) || 0, sec: Number(totals.sec) || 0 },
      today: { plays: Number(today.plays) || 0, sec: Number(today.sec) || 0 },
      week: { plays: Number(week.plays) || 0, sec: Number(week.sec) || 0 },
      days,
      topArtists,
      topTracks,
      recent,
      localCount,
      generatedAt: nowMs,
    };
  } catch (e) {
    return { ok: false, message: e.message || '读取统计失败' };
  }
}

function clearStats() {
  if (!db) return false;
  try {
    db.exec('DELETE FROM play_events');
    return true;
  } catch {
    return false;
  }
}

// ---------------- 本地音乐库 ----------------

function readRange(fd, start, length) {
  if (length <= 0) return Buffer.alloc(0);
  const buf = Buffer.alloc(length);
  try {
    const n = fs.readSync(fd, buf, 0, length, start);
    return buf.subarray(0, n);
  } catch {
    return Buffer.alloc(0);
  }
}

function decodeId3Text(buf) {
  if (!buf || !buf.length) return '';
  const enc = buf[0];
  let body = buf.subarray(1);
  let text = '';
  try {
    if (enc === 0) text = body.toString('latin1');
    else if (enc === 1) {
      if (body[0] === 0xff && body[1] === 0xfe) text = body.subarray(2).toString('utf16le');
      else if (body[0] === 0xfe && body[1] === 0xff) {
        const swapped = Buffer.from(body.subarray(2));
        swapped.swap16();
        text = swapped.toString('utf16le');
      } else text = body.toString('utf16le');
    } else if (enc === 2) {
      const swapped = Buffer.from(body);
      if (swapped.length % 2 === 0) swapped.swap16();
      text = swapped.toString('utf16le');
    } else text = body.toString('utf8');
  } catch {
    text = '';
  }
  return text.replace(/\u0000+$/g, '').replace(/\u0000/g, ' / ').trim();
}

function synchsafe(buf, off) {
  return ((buf[off] & 0x7f) << 21) | ((buf[off + 1] & 0x7f) << 14) | ((buf[off + 2] & 0x7f) << 7) | (buf[off + 3] & 0x7f);
}

function parseId3v2(fd, fileSize) {
  const out = { audioStart: 0, title: '', artist: '', album: '', durationMs: 0, hasTag: false };
  const head = readRange(fd, 0, 10);
  if (head.length < 10 || head.toString('latin1', 0, 3) !== 'ID3') return out;
  const major = head[3];
  const flags = head[5];
  const tagSize = synchsafe(head, 6);
  if (!tagSize || tagSize > fileSize) return out;
  out.audioStart = 10 + tagSize + (flags & 0x10 ? 10 : 0);
  out.hasTag = true;
  const limit = Math.min(tagSize, 1024 * 1024);
  const buf = readRange(fd, 10, limit);
  let off = 0;
  if (flags & 0x40) {
    if (major === 4) off += synchsafe(buf, 0);
    else off += 4 + ((buf[0] << 24) | (buf[1] << 16) | (buf[2] << 8) | buf[3]);
  }
  const map = { TIT2: 'title', TPE1: 'artist', TALB: 'album', TT2: 'title', TP1: 'artist', TAL: 'album' };
  while (off + 10 <= buf.length) {
    if (buf[off] === 0) break;
    let id = '';
    let size = 0;
    let headerLen = 10;
    if (major === 2) {
      id = buf.toString('latin1', off, off + 3);
      size = (buf[off + 3] << 16) | (buf[off + 4] << 8) | buf[off + 5];
      headerLen = 6;
    } else {
      id = buf.toString('latin1', off, off + 4);
      size = major === 4 ? synchsafe(buf, off + 4) : ((buf[off + 4] << 24) | (buf[off + 5] << 16) | (buf[off + 6] << 8) | buf[off + 7]);
      if (major === 4 && buf[off + 8] & 0x01) headerLen = 10; // data length indicator still body-based in most tags
    }
    if (!/^[A-Z0-9]{3,4}$/.test(id) || size <= 0 || size > 16 * 1024 * 1024) break;
    if (off + headerLen + size > buf.length) break;
    if (map[id]) {
      const val = decodeId3Text(buf.subarray(off + headerLen, off + headerLen + size));
      if (val && !out[map[id]]) out[map[id]] = val;
    } else if (id === 'TLEN') {
      const lenStr = decodeId3Text(buf.subarray(off + headerLen, off + headerLen + size)).replace(/[^0-9]/g, '');
      if (lenStr) out.durationMs = Math.round(Number(lenStr) / 1000);
    }
    off += headerLen + size;
  }
  return out;
}

function mp3FrameInfo(b) {
  if (b.length < 4 || b[0] !== 0xff || (b[1] & 0xe0) !== 0xe0) return null;
  const verBits = (b[1] >> 3) & 0x03; // 3 MPEG1, 2 MPEG2, 0 MPEG2.5
  const layerBits = (b[1] >> 1) & 0x03; // 1 Layer III, 2 Layer II, 3 Layer I
  if (verBits === 1 || layerBits === 0) return null;
  const brIdx = (b[2] >> 4) & 0x0f;
  const srIdx = (b[2] >> 2) & 0x03;
  if (brIdx === 0 || brIdx === 15 || srIdx === 3) return null;
  const isV1 = verBits === 3;
  const BR_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
  const BR_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
  const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
  let bitrate;
  if (layerBits === 1) bitrate = (isV1 ? BR_V1_L3[brIdx] : BR_V2_L3[brIdx]) * 1000;
  else if (layerBits === 2) bitrate = (isV1 ? [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 0][brIdx] : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0][brIdx]) * 1000;
  else bitrate = (isV1 ? [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448, 0][brIdx] : [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256, 0][brIdx]) * 1000;
  if (!bitrate) return null;
  const sampleRate = SR[verBits][srIdx];
  let samplesPerFrame = 1152;
  if (layerBits === 3) samplesPerFrame = 384;
  else if (layerBits === 2) samplesPerFrame = 1152;
  else if (!isV1) samplesPerFrame = 576;
  const padding = (b[2] >> 1) & 1;
  const frameLen = layerBits === 3 ? Math.floor((12 * bitrate) / sampleRate + padding) * 4 : Math.floor((samplesPerFrame / 8) * bitrate / sampleRate) + padding;
  return { version: verBits, layer: layerBits, bitrate, sampleRate, samplesPerFrame, frameLen, isV1 };
}

function parseMp3Duration(fd, fileSize, audioStart) {
  let pos = audioStart;
  const end = Math.max(audioStart, fileSize - 128);
  for (let tries = 0; tries < 12 && pos + 4 < end; tries++) {
    const b = readRange(fd, pos, Math.min(64 * 1024, end - pos));
    let found = -1;
    for (let i = 0; i + 4 <= b.length; i++) {
      if (mp3FrameInfo(b.subarray(i, i + 4))) { found = i; break; }
    }
    if (found < 0) break;
    pos += found;
    const info = mp3FrameInfo(readRange(fd, pos, 4));
    if (!info) break;
    // Xing/Info VBR header
    const side = info.isV1 ? (info.version === 3 ? (0, 17) : 17) : 9;
    const tagPos = pos + 4 + (info.layer === 3 ? (info.isV1 ? 17 : 9) : (info.isV1 ? 32 : 17));
    const xing = readRange(fd, tagPos, 16);
    const tag = xing.toString('latin1', 0, 4);
    if (tag === 'Xing' || tag === 'Info') {
      const xflags = xing.readUInt32BE(4);
      if (xflags & 0x01) {
        const frames = xing.readUInt32BE(8);
        if (frames > 0) return Math.round((frames * info.samplesPerFrame) / info.sampleRate);
      }
    }
    const audioBytes = Math.max(0, end - pos);
    return Math.round((audioBytes * 8) / info.bitrate);
  }
  return 0;
}

function parseFlacMeta(fd, fileSize) {
  const out = { title: '', artist: '', album: '', duration: 0 };
  const head = readRange(fd, 0, 4);
  if (head.toString('latin1') !== 'fLaC') return out;
  let off = 4;
  let first = true;
  for (let guard = 0; guard < 32 && off + 4 < fileSize; guard++) {
    const h = readRange(fd, off, 4);
    if (h.length < 4) break;
    const last = (h[0] & 0x80) !== 0;
    const type = h[0] & 0x7f;
    const len = (h[1] << 16) | (h[2] << 8) | h[3];
    if (first && type === 0 && len >= 34) {
      first = false;
      const b = readRange(fd, off + 4, 34);
      if (b.length >= 18) {
        const sampleRate = (b[10] << 12) | (b[11] << 4) | (b[12] >> 4);
        const total = (b[13] & 0x0f) * 4294967296 + b[14] * 16777216 + b[15] * 65536 + b[16] * 256 + b[17];
        if (sampleRate > 0 && total > 0) out.duration = Math.round(total / sampleRate);
      }
    } else if (type === 4 && len > 8 && len < 1024 * 1024) {
      const b = readRange(fd, off + 4, len);
      let p = 0;
      if (p + 4 <= b.length) {
        p += 4 + b.readUInt32LE(p); // vendor
        if (p + 4 <= b.length) {
          const count = b.readUInt32LE(p); p += 4;
          for (let i = 0; i < count && p + 4 <= b.length; i++) {
            const clen = b.readUInt32LE(p); p += 4;
            if (p + clen > b.length) break;
            const line = b.toString('utf8', p, p + clen);
            const eq = line.indexOf('=');
            if (eq > 0) {
              const key = line.slice(0, eq).toUpperCase();
              const val = line.slice(eq + 1);
              if (key === 'TITLE' && !out.title) out.title = val;
              else if (key === 'ARTIST' && !out.artist) out.artist = val;
              else if (key === 'ALBUM' && !out.album) out.album = val;
            }
            p += clen;
          }
        }
      }
    }
    off += 4 + len;
    if (last) break;
  }
  return out;
}

function parseWavDuration(fd, fileSize) {
  const head = readRange(fd, 0, 12);
  if (head.length < 12 || head.toString('latin1', 0, 4) !== 'RIFF' || head.toString('latin1', 8, 12) !== 'WAVE') return 0;
  let off = 12;
  let byteRate = 0;
  let dataSize = 0;
  for (let guard = 0; guard < 64 && off + 8 <= fileSize; guard++) {
    const ch = readRange(fd, off, 8);
    if (ch.length < 8) break;
    const id = ch.toString('latin1', 0, 4);
    const size = ch.readUInt32LE(4);
    if (id === 'fmt ' && size >= 16) {
      const fmt = readRange(fd, off + 8, Math.min(size, 32));
      if (fmt.length >= 16) byteRate = fmt.readUInt32LE(8);
    } else if (id === 'data') {
      dataSize = Math.min(size, fileSize - off - 8);
      break;
    }
    off += 8 + size + (size % 2);
  }
  return byteRate > 0 && dataSize > 0 ? Math.round(dataSize / byteRate) : 0;
}

function parseM4aMeta(fd, fileSize) {
  const out = { title: '', artist: '', album: '', duration: 0 };
  const walk = (start, end, ctx, depth) => {
    let pos = start;
    let guard = 0;
    while (pos + 8 <= end && guard++ < 200) {
      const h = readRange(fd, pos, 8);
      if (h.length < 8) break;
      let size = h.readUInt32BE(0);
      const type = h.toString('latin1', 4, 8);
      let headerLen = 8;
      if (size === 1)
        if (pos + 16 > end) break;
      if (size === 1) {
        const ext = readRange(fd, pos + 8, 8);
        size = ext.readUInt32BE(0) * 4294967296 + ext.readUInt32BE(4);
        headerLen = 16;
      } else if (size === 0) size = end - pos;
      if (size < headerLen || pos + size > end) break;
      const bodyStart = pos + headerLen;
      const bodyEnd = pos + size;
      if (type === 'mvhd') {
        const b = readRange(fd, bodyStart, Math.min(32, bodyEnd - bodyStart));
        if (b.length >= 20) {
          const ver = b[0];
          let timescale = 0, duration = 0;
          if (ver === 1 && b.length >= 32) { timescale = b.readUInt32BE(20); duration = Number(b.readBigUInt64BE(24)); }
          else { timescale = b.readUInt32BE(12); duration = b.readUInt32BE(16); }
          if (timescale > 0 && duration > 0) out.duration = Math.round(duration / timescale);
        }
      } else if (type === '\xa9nam' || type === '\xa9ART' || type === '\xa9alb') {
        const data = findAtom(fd, bodyStart, bodyEnd, 'data');
        if (data) {
          const payload = readRange(fd, data.start + 8, Math.min(4096, data.end - data.start - 8));
          const raw = payload.subarray(8); // 4 bytes type + 4 bytes locale
          const txt = raw.toString('utf8').replace(/\u0000+$/g, '').trim();
          if (txt) {
            if (type === '\xa9nam') out.title = out.title || txt;
            else if (type === '\xa9ART') out.artist = out.artist || txt;
            else out.album = out.album || txt;
          }
        }
      } else if (ctx === 'moov' && (type === 'udta' || type === 'meta')) {
        walk(bodyStart + (type === 'meta' ? 4 : 0), bodyEnd, type, depth + 1);
      } else if (ctx === 'meta' && type === 'ilst') {
        walk(bodyStart, bodyEnd, 'ilst', depth + 1);
      } else if (ctx === 'ilst') {
        walk(bodyStart, bodyEnd, 'item', depth + 1);
      }
      pos = bodyEnd;
    }
  };
  const findAtom = (fd2, start, end, wanted) => {
    let pos = start;
    let guard = 0;
    while (pos + 8 <= end && guard++ < 40) {
      const h = readRange(fd2, pos, 8);
      if (h.length < 8) break;
      let size = h.readUInt32BE(0);
      const type = h.toString('latin1', 4, 8);
      let headerLen = 8;
      if (size === 1) {
        const ext = readRange(fd2, pos + 8, 8);
        size = ext.readUInt32BE(0) * 4294967296 + ext.readUInt32BE(4);
        headerLen = 16;
      } else if (size === 0) size = end - pos;
      if (size < headerLen || pos + size > end) break;
      if (type === wanted) return { start: pos + headerLen, end: pos + size };
      pos += size;
    }
    return null;
  };
  // top-level boxes
  let pos = 0;
  let guard = 0;
  while (pos + 8 <= fileSize && guard++ < 200) {
    const h = readRange(fd, pos, 8);
    if (h.length < 8) break;
    let size = h.readUInt32BE(0);
    const type = h.toString('latin1', 4, 8);
    let headerLen = 8;
    if (size === 1) {
      const ext = readRange(fd, pos + 8, 8);
      size = ext.readUInt32BE(0) * 4294967296 + ext.readUInt32BE(4);
      headerLen = 16;
    } else if (size === 0) size = fileSize - pos;
    if (size < headerLen) break;
    if (type === 'moov') walk(pos + headerLen, Math.min(pos + size, fileSize), 'moov', 0);
    pos += size;
  }
  return out;
}

function parseOggMeta(fd, fileSize) {
  const out = { title: '', artist: '', album: '', duration: 0 };
  const head = readRange(fd, 0, Math.min(64 * 1024, fileSize));
  if (head.length < 64 || head.toString('latin1', 0, 4) !== 'OggS') return out;
  let sampleRate = 0;
  let granuleBase = 0;
  const vIdx = head.indexOf(Buffer.from('vorbis', 'latin1'));
  if (vIdx >= 0 && head[vIdx - 1] === 1) {
    sampleRate = head.readUInt32LE(vIdx + 7);
  } else {
    const oIdx = head.indexOf(Buffer.from('OpusHead', 'latin1'));
    if (oIdx >= 0) {
      sampleRate = 48000;
      granuleBase = 0;
    }
  }
  if (!sampleRate) return out;
  const tailLen = Math.min(65536, fileSize);
  const tail = readRange(fd, fileSize - tailLen, tailLen);
  for (let i = tail.length - 4; i >= 0; i--) {
    if (tail[i] === 0x4f && tail[i + 1] === 0x67 && tail[i + 2] === 0x67 && tail[i + 3] === 0x53) {
      if (i + 14 <= tail.length) {
        const gran = Number(tail.readBigUInt64LE(i + 6));
        if (gran > 0) { out.duration = Math.round((gran - granuleBase) / sampleRate); break; }
      }
    }
  }
  // simple Vorbis comment extraction
  const text = head.toString('utf8');
  const pick = (key) => {
    const re = new RegExp('(?:^|[^A-Za-z])' + key + '=([^\\u0000\\r\\n]{1,120})', 'i');
    const m = text.match(re);
    return m ? m[1].trim() : '';
  };
  out.title = pick('TITLE');
  out.artist = pick('ARTIST');
  out.album = pick('ALBUM');
  return out;
}

function readAudioMeta(full, ext, filename) {
  const fallback = { name: '', artist: '', album: '', duration: 0 };
  let fd;
  try {
    const st = fs.statSync(full);
    fd = fs.openSync(full, 'r');
    let meta = fallback;
    if (ext === '.mp3') {
      const id3 = parseId3v2(fd, st.size);
      const dur = id3.durationMs || parseMp3Duration(fd, st.size, id3.audioStart) * 1000;
      meta = { name: id3.title, artist: id3.artist, album: id3.album, duration: Math.round((dur || 0) / 1000) };
    } else if (ext === '.flac') {
      const f = parseFlacMeta(fd, st.size);
      meta = { name: f.title, artist: f.artist, album: f.album, duration: f.duration };
    } else if (ext === '.wav') {
      meta = { ...fallback, duration: parseWavDuration(fd, st.size) };
    } else if (ext === '.m4a' || ext === '.mp4' || ext === '.aac') {
      if (ext !== '.aac') {
        const m = parseM4aMeta(fd, st.size);
        meta = { name: m.title, artist: m.artist, album: m.album, duration: m.duration };
      }
    } else if (ext === '.ogg' || ext === '.opus') {
      const o = parseOggMeta(fd, st.size);
      meta = { name: o.title, artist: o.artist, album: o.album, duration: o.duration };
    }
    return meta;
  } catch {
    return fallback;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

function splitName(filename) {
  const base = filename.replace(/\.[^.]+$/, '').replace(/^\d{2,3}[\s._-]+/, '').trim();
  const m = base.match(/^(.{1,60}?)\s+[-–—]\s+(.{1,80})$/);
  if (m) return { artist: m[1].trim(), name: m[2].trim() };
  return { artist: '未知歌手', name: base || filename };
}

function scanFolder(folder, opts = {}) {
  if (!db) return { ok: false, message: '数据库未初始化' };
  const root = path.resolve(String(folder || '').trim());
  if (!root || !fs.existsSync(root)) return { ok: false, message: '文件夹不存在' };
  let stat;
  try {
    stat = fs.statSync(root);
  } catch {
    return { ok: false, message: '无法读取文件夹' };
  }
  if (!stat.isDirectory()) return { ok: false, message: '请选择一个文件夹' };

  const found = [];
  const walk = (dir, depth) => {
    if (depth > SCAN_DEPTH || found.length >= MAX_SCAN_FILES) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (found.length >= MAX_SCAN_FILES) break;
      if (ent.name.startsWith('.') || ent.name === 'node_modules' || ent.name === '$RECYCLE.BIN' || ent.name === 'System Volume Information') continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full, depth + 1);
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (!AUDIO_EXTS.has(ext)) continue;
        let st;
        try {
          st = fs.statSync(full);
        } catch {
          continue;
        }
        if (st.size < 30 * 1024 || opts.maxBytes && st.size > opts.maxBytes) continue;
        const parsed = splitName(ent.name);
        const meta = readAudioMeta(full, ext, ent.name);
        const folderAlbum = path.basename(dir) === path.basename(root) ? '' : path.basename(dir);
        found.push({
          path: full,
          folder: root,
          name: meta.name || parsed.name,
          artist: meta.artist || parsed.artist,
          album: meta.album || folderAlbum,
          ext,
          duration: Math.max(0, Math.round(Number(meta.duration) || 0)),
          size: st.size,
          mtime: Math.round(st.mtimeMs || 0),
        });
      }
    }
  };
  walk(root, 0);

  const upsert = db.prepare(`
    INSERT INTO local_tracks (path, folder, name, artist, album, ext, duration, size, mtime, added_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(path) DO UPDATE SET
      folder = excluded.folder, name = excluded.name, artist = excluded.artist, album = excluded.album,
      ext = excluded.ext, duration = excluded.duration, size = excluded.size, mtime = excluded.mtime
  `);
  const t = now();
  let added = 0;
  const before = Number((db.prepare('SELECT COUNT(*) AS c FROM local_tracks').get() || {}).c || 0);
  try {
    db.exec('BEGIN');
    for (const f of found) {
      const existed = db.prepare('SELECT id FROM local_tracks WHERE path = ?').get(f.path);
      upsert.run(f.path, f.folder, f.name, f.artist, f.album, f.ext, f.duration, f.size, f.mtime, t);
      if (!existed) added += 1;
    }
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    return { ok: false, message: e.message || '写入本地曲库失败' };
  }
  const total = Number((db.prepare('SELECT COUNT(*) AS c FROM local_tracks').get() || {}).c || 0);
  return { ok: true, folder: root, scanned: found.length, added, updated: Math.max(0, found.length - added), total, truncated: found.length >= MAX_SCAN_FILES, before };
}

function mapLocalTrack(r) {
  return {
    id: Number(r.id),
    hash: `local:${r.id}`,
    localId: Number(r.id),
    source: 'local',
    name: String(r.name || '未知歌曲'),
    artist: String(r.artist || '未知歌手'),
    album: String(r.album || ''),
    cover: '',
    duration: Number(r.duration) || 0,
    size: Number(r.size) || 0,
    ext: String(r.ext || ''),
    folder: String(r.folder || ''),
    path: String(r.path || ''),
    addedAt: Number(r.added_at) || 0,
  };
}

function listLocalTracks() {
  if (!db) return [];
  try {
    return db.prepare('SELECT * FROM local_tracks ORDER BY artist COLLATE NOCASE, name COLLATE NOCASE LIMIT 3000').all().map(mapLocalTrack);
  } catch {
    return [];
  }
}

function getLocalTrack(id) {
  if (!db) return null;
  try {
    const r = db.prepare('SELECT * FROM local_tracks WHERE id = ?').get(Number(id));
    return r ? mapLocalTrack(r) : null;
  } catch {
    return null;
  }
}

function deleteLocalTrack(id) {
  if (!db) return false;
  try {
    const info = db.prepare('DELETE FROM local_tracks WHERE id = ?').run(Number(id));
    return Number(info.changes) > 0;
  } catch {
    return false;
  }
}

function removeMissingLocalTracks() {
  if (!db) return 0;
  try {
    const rows = db.prepare('SELECT id, path FROM local_tracks').all();
    let removed = 0;
    const del = db.prepare('DELETE FROM local_tracks WHERE id = ?');
    for (const r of rows) {
      if (!fs.existsSync(r.path)) {
        del.run(r.id);
        removed += 1;
      }
    }
    return removed;
  } catch {
    return 0;
  }
}

function getDbInfo() {
  let size = 0;
  try {
    size = fs.statSync(dbPath).size;
    for (const ext of ['-wal', '-shm']) {
      try { size += fs.statSync(dbPath + ext).size; } catch {}
    }
  } catch {}
  let counts = { accounts: 0, playEvents: 0, localTracks: 0, settings: 0 };
  try {
    counts.accounts = Number((db.prepare('SELECT COUNT(*) AS c FROM accounts').get() || {}).c || 0);
    counts.playEvents = Number((db.prepare('SELECT COUNT(*) AS c FROM play_events').get() || {}).c || 0);
    counts.localTracks = Number((db.prepare('SELECT COUNT(*) AS c FROM local_tracks').get() || {}).c || 0);
    counts.settings = Number((db.prepare('SELECT COUNT(*) AS c FROM settings').get() || {}).c || 0);
  } catch {}
  return { path: dbPath, dataDir, size, counts };
}

function hashFile(filePath) {
  let fd = -1;
  try {
    fd = fs.openSync(filePath, 'r');
    const hash = crypto.createHash('sha256');
    const buf = Buffer.allocUnsafe(1024 * 1024);
    let pos = 0;
    for (;;) {
      const n = fs.readSync(fd, buf, 0, buf.length, pos);
      if (n <= 0) break;
      hash.update(n === buf.length ? buf : buf.subarray(0, n));
      pos += n;
    }
    return hash.digest('hex');
  } catch {
    return '';
  } finally {
    if (fd >= 0) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

const api = {
  init,
  saveAccount,
  clearCurrentAccount,
  getCurrentAccountSession,
  listAccounts,
  removeAccount,
  getAllSettings,
  setSetting,
  recordPlay,
  updateListen,
  getStatsOverview,
  clearStats,
  scanFolder,
  listLocalTracks,
  getLocalTrack,
  deleteLocalTrack,
  removeMissingLocalTracks,
  getDbInfo,
  hashFile,
  get path() { return dbPath; },
};

module.exports = api;