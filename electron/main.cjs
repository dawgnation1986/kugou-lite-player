'use strict';

/**
 * Kugou Lite Player —— Electron 主进程
 * 启动流程：选一个本机空闲端口 → 用 Electron 自带 Node 运行 server/index.cjs（KuGouMusicApi 进程内加载）
 * → 轮询本地服务就绪 → BrowserWindow 加载 http://127.0.0.1:<port>/。
 * 打包时关闭 asar（见 package.json build.asar=false），让子进程能直接从真实文件系统读取内置接口源码。
 */

const { app, BrowserWindow, Menu, shell, dialog, Tray, nativeImage, ipcMain, globalShortcut } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const net = require('node:net');
const http = require('node:http');
const { spawn } = require('node:child_process');

const APP_ROOT = path.join(__dirname, '..');
const DEV_URL = (process.env.KG_DEV_URL || '').trim();
const IS_WIN = process.platform === 'win32';

if (process.platform === 'linux' && typeof process.getuid === 'function' && process.getuid() === 0) {
  // root 环境下 Chromium 必须关闭沙箱才能启动（仅影响 Linux root 用户）
  app.commandLine.appendSwitch('no-sandbox');
}

// ---- 内存占用优化：默认只做低风险项，避免 Windows 上 GPU/网络进程合并导致白屏 ----
// KG_COMPAT=1：关闭硬件加速（个别显卡驱动黑屏/白屏时用）
// KG_TURBO=1 ：可选激进模式，合并 GPU/音频/网络进程（Linux 正常，部分 Windows 显卡会白屏，默认关闭）
const COMPAT_MODE = process.env.KG_COMPAT === '1';
const TURBO_MODE = !COMPAT_MODE && process.env.KG_TURBO === '1';
const DISABLED_FEATURES = [
  'SpareRendererForSitePerProcess', 'Translate', 'MediaRouter', 'OptimizationHints', 'AutofillServerCommunication',
  'CalculateNativeWinOcclusion', 'BackForwardCache', 'InterestFeedContentSuggestions', 'PrivacySandboxSettings4',
  'NetworkTimeServiceQuerying',
].concat(TURBO_MODE ? ['AudioServiceOutOfProcess', 'NetworkServiceInProcess'] : []);
app.commandLine.appendSwitch('disable-features', DISABLED_FEATURES.join(','));
app.commandLine.appendSwitch('renderer-process-limit', '1');
if (COMPAT_MODE) {
  app.disableHardwareAcceleration();
}
if (TURBO_MODE) {
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('enable-features', 'NetworkServiceInProcess');
}
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=256 --optimize-for-size');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');

let mainWindow = null;
let serverProc = null;
let logStream = null;
let quitting = false;
let currentOrigin = '';
let logFile = '';
let tray = null;
let trayBalloonShown = false;
let closeToTray = true;
let miniMode = false;
let normalWindowBounds = null;
const trayState = { hasTrack: false, playing: false, title: '', artist: '', liked: false, mini: false };

function desktopSettingsFile() {
  return path.join(resolveDataDir(), 'desktop-settings.json');
}

// v1.3 及更早版本的数据在 %APPDATA%/Kugou Lite Player 下，升级到 v1.4 后统一迁到应用目录旁的 data 下
function migrateLegacyData() {
  const dataDir = resolveDataDir();
  const legacyRoot = app.getPath('userData');
  if (!legacyRoot) return;
  if (path.resolve(dataDir) === path.resolve(path.join(legacyRoot, 'data'))) return;
  const copyIfMissing = (src, dst, label) => {
    try {
      if (!fs.existsSync(src) || fs.existsSync(dst)) return;
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
      writeLog(`[electron] 已迁移旧数据 ${label}: ${src} -> ${dst}\n`);
    } catch (e) {
      writeLog(`[electron] 迁移旧数据失败 ${label}: ${e.message}\n`);
    }
  };
  fs.mkdirSync(dataDir, { recursive: true });
  copyIfMissing(path.join(legacyRoot, 'data', 'session.json'), path.join(dataDir, 'session.json'), 'session.json');
  copyIfMissing(path.join(legacyRoot, 'data', 'kugou-lite.db'), path.join(dataDir, 'kugou-lite.db'), 'kugou-lite.db');
  copyIfMissing(path.join(legacyRoot, 'desktop-settings.json'), path.join(dataDir, 'desktop-settings.json'), 'desktop-settings.json');
  copyIfMissing(path.join(legacyRoot, 'data', 'desktop-settings.json'), path.join(dataDir, 'desktop-settings.json'), 'desktop-settings.json');
  // 本地曲库如果记录了旧的相对路径不需要改：曲库存的是用户音乐文件的绝对路径
}

function loadDesktopSettings() {
  try {
    const raw = fs.readFileSync(desktopSettingsFile(), 'utf8');
    const j = JSON.parse(raw);
    if (typeof j.closeToTray === 'boolean') closeToTray = j.closeToTray;
  } catch {}
}

function saveDesktopSettings() {
  try {
    const file = desktopSettingsFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ closeToTray }, null, 2), 'utf8');
  } catch {}
}

function broadcastDesktopSettings() {
  try {
    const wins = BrowserWindow.getAllWindows();
    for (const w of wins) {
      if (!w.isDestroyed()) w.webContents.send('desktop:settings', { closeToTray });
    }
  } catch {}
}

function showMainWindow() {
  const win = mainWindow;
  if (!win || win.isDestroyed()) {
    if (currentOrigin) createWindow(currentOrigin);
    return;
  }
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show();
  win.focus();
}

function sendTrayCommand(command) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('tray:command', command);
}

function trayIcon() {
  const png = path.join(APP_ROOT, 'build', 'icon.png');
  const ico = path.join(APP_ROOT, 'build', 'icon.ico');
  const candidates = IS_WIN ? [ico, png] : [png, ico];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    let img = nativeImage.createFromPath(file);
    if (img && !img.isEmpty()) {
      const size = IS_WIN ? 16 : 22;
      try {
        const resized = img.resize({ width: size, height: size });
        if (resized && !resized.isEmpty()) img = resized;
      } catch {}
      return img;
    }
  }
  return nativeImage.createEmpty();
}

function rebuildTrayMenu() {
  if (!tray) return;
  const s = trayState;
  const fullTrack = s.hasTrack ? `${s.title}${s.artist ? ' — ' + s.artist : ''}` : '当前没有播放歌曲';
  const trackLine = fullTrack.length > 44 ? fullTrack.slice(0, 44) + '…' : fullTrack;
  const menu = Menu.buildFromTemplate([
    { label: '显示主窗口', click: () => showMainWindow() },
    { label: s.mini ? '返回主窗口' : '迷你播放器', click: () => { showMainWindow(); sendTrayCommand('toggle-mini'); } },
    { type: 'separator' },
    { label: trackLine, enabled: false },
    { label: s.playing ? '⏸  暂停' : '▶  播放', enabled: s.hasTrack, click: () => sendTrayCommand('toggle-play') },
    { label: '⏮  上一首', enabled: s.hasTrack, click: () => sendTrayCommand('prev') },
    { label: '⏭  下一首', enabled: s.hasTrack, click: () => sendTrayCommand('next') },
    { label: s.liked ? '♥  取消喜欢当前歌曲' : '♡  喜欢当前歌曲', enabled: s.hasTrack, click: () => sendTrayCommand('toggle-like') },
    { type: 'separator' },
    {
      label: '关闭窗口时最小化到托盘（常驻后台）',
      type: 'checkbox',
      checked: closeToTray,
      click: (item) => {
        closeToTray = Boolean(item.checked);
        saveDesktopSettings();
        broadcastDesktopSettings();
        rebuildTrayMenu();
      },
    },
    { type: 'separator' },
    {
      label: '退出概念播放器',
      click: () => {
        quitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  try {
    tray.setToolTip(
      s.hasTrack
        ? `概念播放器 · ${s.playing ? '正在播放' : '已暂停'}：${s.title}${s.artist ? ' - ' + s.artist : ''}`
        : '概念播放器 · 打开即听'
    );
  } catch {}
}

function setMiniMode(enabled) {
  const on = Boolean(enabled);
  const win = mainWindow;
  if (!win || win.isDestroyed()) {
    miniMode = on;
    return { ok: false, mini: miniMode };
  }
  try {
    if (on && !miniMode) {
      normalWindowBounds = win.getBounds();
      const wasMaximized = win.isMaximized();
      if (wasMaximized) win.unmaximize();
      win.setResizable(true);
      win.setMinimumSize(340, 460);
      win.setSize(380, 560);
      win.center();
      win.setResizable(false);
      win.setAlwaysOnTop(true, 'floating');
    } else if (!on && miniMode) {
      win.setAlwaysOnTop(false);
      win.setResizable(true);
      win.setMinimumSize(1000, 660);
      if (normalWindowBounds && normalWindowBounds.width >= 1000 && normalWindowBounds.height >= 660) {
        win.setBounds(normalWindowBounds);
      } else {
        win.setSize(1380, 880);
      }
    } else if (!on) {
      return { ok: true, mini: false };
    }
    miniMode = on;
    trayState.mini = on;
    rebuildTrayMenu();
    return { ok: true, mini: miniMode };
  } catch (e) {
    writeLog(`[electron] 切换迷你模式失败: ${e.message}\n`);
    return { ok: false, mini: miniMode, message: e.message };
  }
}

function createTray() {
  if (tray) return;
  try {
    const img = trayIcon();
    if (!img || img.isEmpty()) {
      writeLog('[electron] 托盘图标文件缺失，跳过创建托盘\n');
      return;
    }
    tray = new Tray(img);
    tray.on('click', () => showMainWindow());
    tray.on('double-click', () => showMainWindow());
    rebuildTrayMenu();
  } catch (e) {
    writeLog(`[electron] 创建托盘失败: ${e.message}\n`);
    tray = null;
  }
}

function setupIpc() {
  ipcMain.on('tray:state', (_event, state) => {
    const st = state && typeof state === 'object' ? state : {};
    trayState.hasTrack = Boolean(st.hasTrack);
    trayState.playing = Boolean(st.playing);
    trayState.liked = Boolean(st.liked);
    trayState.title = String(st.title || '').slice(0, 120);
    trayState.artist = String(st.artist || '').slice(0, 80);
    if (typeof st.mini === 'boolean') trayState.mini = st.mini;
    rebuildTrayMenu();
  });
  ipcMain.handle('app:get-desktop-settings', () => ({ closeToTray }));
  ipcMain.handle('app:set-close-to-tray', (_event, enabled) => {
    closeToTray = Boolean(enabled);
    saveDesktopSettings();
    rebuildTrayMenu();
    broadcastDesktopSettings();
    return { closeToTray };
  });
  ipcMain.on('window:hide-to-tray', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
  });
  ipcMain.on('window:show', () => showMainWindow());
  ipcMain.handle('window:set-mini', (_event, enabled) => setMiniMode(enabled));

  ipcMain.handle('local:pick-folder', async () => {
    try {
      const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
      const res = await dialog.showOpenDialog(win, {
        title: '选择本地音乐文件夹',
        properties: ['openDirectory'],
      });
      if (res.canceled || !res.filePaths || !res.filePaths.length) return { ok: false, canceled: true };
      return { ok: true, folder: res.filePaths[0] };
    } catch (e) {
      return { ok: false, message: e.message || '无法打开文件夹选择框' };
    }
  });

  ipcMain.handle('app:get-memory-info', () => {
    try {
      const metrics = app.getAppMetrics();
      const processes = metrics.map((m) => ({
        pid: m.pid,
        type: m.type || '',
        name: m.name || '',
        workingSetMB: Math.round(((m.memory && m.memory.workingSetSize) || 0) / 102.4) / 10,
        privateMB: Math.round(((m.memory && m.memory.privateBytes) || 0) / 102.4) / 10,
      }));
      const totalWorkingSetMB = Math.round(processes.reduce((a, b) => a + (b.workingSetMB || 0), 0) * 10) / 10;
      const totalPrivateMB = Math.round(processes.reduce((a, b) => a + (b.privateMB || 0), 0) * 10) / 10;
      const mainRssMB = Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10;
      return { ok: true, workingSetMB: totalWorkingSetMB, privateMB: totalPrivateMB, totalWorkingSetMB, mainRssMB, processCount: processes.length, processes };
    } catch (e) {
      return { ok: false, message: e.message || '无法获取内存信息' };
    }
  });

  ipcMain.handle('update:install', async (_event, payload) => {
    if (!app.isPackaged) return { ok: false, message: '开发模式不能自动覆盖安装，请使用打包后的版本' };
    if (!IS_WIN) return { ok: false, message: '自动覆盖安装目前仅支持 Windows 打包版' };
    try {
      const dataDir = resolveDataDir();
      const stagingRoot = path.join(dataDir, 'updates', 'staging');
      const stagingDir = payload && payload.stagingDir ? path.resolve(String(payload.stagingDir)) : '';
      const rel = stagingDir ? path.relative(stagingRoot, stagingDir) : '';
      if (!stagingDir || !rel || rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(stagingDir)) {
        return { ok: false, message: '更新暂存目录无效，请重新下载或重新解压更新包' };
      }
      let srcRoot = stagingDir;
      let entries = [];
      try { entries = fs.readdirSync(stagingDir); } catch {}
      let hasExe = entries.some((n) => /\.exe$/i.test(n));
      if (!hasExe && entries.length === 1) {
        const only = path.join(stagingDir, entries[0]);
        try {
          if (fs.statSync(only).isDirectory()) {
            const sub = fs.readdirSync(only);
            if (sub.some((n) => /\.exe$/i.test(n))) { srcRoot = only; hasExe = true; }
          }
        } catch {}
      }
      if (!hasExe) return { ok: false, message: '更新包里没有找到程序 exe，无法安装' };
      const appDir = path.dirname(app.getPath('exe'));
      const appExe = path.join(appDir, path.basename(app.getPath('exe')));
      const updaterDir = path.join(dataDir, 'updates');
      fs.mkdirSync(updaterDir, { recursive: true });
      const batPath = path.join(updaterDir, 'apply-update.bat');
      const zipPath = payload && payload.zipPath ? String(payload.zipPath) : '';
      const bq = (p) => '"' + String(p).replace(/%/g, '%%') + '"';
      const waitPs = [`Wait-Process -Id ${mainPidForUpdater()} -ErrorAction SilentlyContinue`];
      if (serverProc && serverProc.pid) waitPs.push(`Wait-Process -Id ${Number(serverProc.pid)} -ErrorAction SilentlyContinue`);
      waitPs.push('Start-Sleep -Milliseconds 900');
      const lines = [
        '@echo off',
        'chcp 65001 >nul',
        'setlocal',
        'title Kugou Lite Player 更新',
        `powershell -NoProfile -ExecutionPolicy Bypass -Command "${waitPs.join('; ')}"`,
        `robocopy ${bq(srcRoot)} ${bq(appDir)} /E /R:5 /W:1 /NFL /NDL /NJH /NJS /NP >nul`,
        'set RC=%ERRORLEVEL%',
        'if %RC% GEQ 8 (',
        '  echo 更新文件复制失败，错误码 %RC%',
        '  timeout /t 5 >nul',
        '  exit /b %RC%',
        ')',
        `rmdir /s /q ${bq(stagingDir)} >nul 2>&1`,
      ];
      if (zipPath && fs.existsSync(zipPath)) lines.push(`del /f /q ${bq(zipPath)} >nul 2>&1`);
      lines.push(`start "" ${bq(appExe)}`);
      lines.push('del "%~f0"');
      fs.writeFileSync(batPath, lines.join('\r\n') + '\r\n', 'utf8');
      const child = spawn('cmd.exe', ['/d', '/s', '/c', `""${batPath}""`], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        windowsVerbatimArguments: true,
      });
      child.unref();
      quitting = true;
      setTimeout(() => {
        try { app.quit(); } catch {}
      }, 500);
      return { ok: true, message: '更新程序已启动，应用即将退出并自动覆盖安装' };
    } catch (e) {
      writeLog(`[electron] 启动自动安装失败: ${e.message}\n`);
      return { ok: false, message: e.message || '启动自动安装失败' };
    }
  });
}

function mainPidForUpdater() {
  return process.pid;
}

function ensureLogFile() {
  if (logFile) return logFile;
  const dir = path.join(resolveDataDir(), 'logs');
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {}
  logFile = path.join(dir, 'server.log');
  return logFile;
}

function writeLog(chunk) {
  try {
    if (!logStream) logStream = fs.createWriteStream(ensureLogFile(), { flags: 'a' });
    logStream.write(chunk);
  } catch {}
  if (!app.isPackaged) {
    try {
      process.stdout.write(chunk);
    } catch {}
  }
}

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

function resolveDataDir() {
  if (process.env.KG_DATA_DIR) return process.env.KG_DATA_DIR;
  if (app.isPackaged) {
    // 数据统一放在程序 exe 同级的 data 目录，不再写 C 盘 AppData
    return path.join(path.dirname(app.getPath('exe')), 'data');
  }
  return path.join(APP_ROOT, 'data');
}

function serverEntry() {
  return path.join(APP_ROOT, 'server', 'index.cjs');
}

function startServer(port) {
  const dataDir = resolveDataDir();
  fs.mkdirSync(dataDir, { recursive: true });
  const logPath = ensureLogFile();
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  writeLog(`\n===== ${new Date().toISOString()} 启动本地服务 port=${port} data=${dataDir} =====\n`);

  const env = {
    ...process.env,
    PORT: String(port),
    ELECTRON_RUN_AS_NODE: '1',
    KG_DATA_DIR: dataDir,
    NODE_ENV: 'production',
  };
  delete env.KG_DEV_URL;

  serverProc = spawn(process.execPath, [serverEntry()], {
    cwd: APP_ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  serverProc.stdout.on('data', (d) => writeLog(d));
  serverProc.stderr.on('data', (d) => writeLog(d));
  serverProc.on('error', (e) => {
    writeLog(`[electron] 无法启动本地服务: ${e.message}\n`);
    if (!quitting) {
      dialog.showErrorBox('概念播放器', `本地服务启动失败：${e.message}\n日志：${logPath}`);
      app.quit();
    }
  });
  serverProc.on('exit', (code, signal) => {
    const wasExpected = quitting || !serverProc;
    serverProc = null;
    writeLog(`[electron] 本地服务退出 code=${code} signal=${signal}\n`);
    if (wasExpected) return;
    dialog.showErrorBox('概念播放器', `本地服务意外退出（code=${code}, signal=${signal}）。\n详细日志：${logPath}`);
    app.quit();
  });
}

function waitForServer(port, timeoutMs = 30000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve();
    };
    const attempt = () => {
      if (settled) return;
      if (!serverProc) return finish(new Error('本地服务进程未能保持运行'));
      const req = http.get({ host: '127.0.0.1', port, path: '/api/session', timeout: 1500 }, (res) => {
        res.resume();
        if (res.statusCode === 200) finish();
        else retry();
      });
      req.on('error', retry);
      req.on('timeout', () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (settled) return;
      if (Date.now() - startedAt > timeoutMs) return finish(new Error('等待本地服务启动超时'));
      setTimeout(attempt, 250);
    };
    attempt();
  });
}

function stopServer() {
  const proc = serverProc;
  serverProc = null;
  if (proc) {
    try {
      if (IS_WIN) {
        spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      } else {
        proc.kill('SIGTERM');
      }
    } catch {
      try {
        proc.kill();
      } catch {}
    }
  }
  if (logStream) {
    try {
      logStream.end();
    } catch {}
    logStream = null;
  }
}

function iconPath() {
  const p = path.join(APP_ROOT, 'build', 'icon.png');
  return fs.existsSync(p) ? p : undefined;
}

function createWindow(origin) {
  currentOrigin = origin;
  const win = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1000,
    minHeight: 660,
    show: false,
    title: '概念播放器',
    backgroundColor: '#f1f3f5',
    icon: iconPath(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  mainWindow = win;

  const isInternal = (url) => url.startsWith(origin);
  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) win.show();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !isInternal(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!isInternal(url)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    writeLog(`[electron] 渲染进程退出: reason=${details && details.reason} exitCode=${details && details.exitCode}\n`);
  });
  win.webContents.on('unresponsive', () => writeLog('[electron] 窗口无响应\n'));
  win.webContents.on('did-fail-load', (_e, _code, _desc, url, isMainFrame) => {
    if (!isMainFrame || quitting || !url || !isInternal(url)) return;
    setTimeout(() => {
      if (!quitting && mainWindow && !mainWindow.isDestroyed()) mainWindow.loadURL(origin + '/');
    }, 700);
  });
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12') {
      win.webContents.toggleDevTools();
      event.preventDefault();
    } else if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) {
      win.webContents.reload();
      event.preventDefault();
    }
  });
  win.on('close', (event) => {
    if (quitting || !closeToTray) return;
    event.preventDefault();
    if (!win.isDestroyed()) {
      win.hide();
      if (IS_WIN && !trayBalloonShown && tray) {
        trayBalloonShown = true;
        try {
          tray.displayBalloon({
            iconType: 'info',
            title: '概念播放器仍在后台运行',
            content: '右键托盘图标可以播放 / 暂停、切歌或喜欢当前歌曲。',
          });
        } catch {}
      }
    }
  });
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  win.loadURL(origin + '/').catch(() => {});
}

function setupMenu() {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }],
      },
      {
        label: '编辑',
        submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }],
      },
      { label: '窗口', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'front' }] },
    ])
  );
}

function registerGlobalShortcuts() {
  const map = {
    MediaPlayPause: 'toggle-play',
    MediaNextTrack: 'next',
    MediaPreviousTrack: 'prev',
    MediaStop: 'toggle-play',
  };
  for (const [accelerator, cmd] of Object.entries(map)) {
    try {
      const ok = globalShortcut.register(accelerator, () => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('tray:command', cmd);
      });
      if (!ok) writeLog(`[electron] 全局媒体键注册失败（可能被其他程序占用）: ${accelerator}\n`);
    } catch (e) {
      writeLog(`[electron] 全局媒体键注册异常 ${accelerator}: ${e.message}\n`);
    }
  }
}

async function boot() {
  setupMenu();
  migrateLegacyData();
  loadDesktopSettings();
  setupIpc();

  let origin = '';
  if (DEV_URL) {
    origin = DEV_URL.replace(/\/+$/, '');
  } else {
    const port = await getFreePort();
    startServer(port);
    await waitForServer(port);
    origin = `http://127.0.0.1:${port}`;
  }
  createWindow(origin);
  createTray();
  registerGlobalShortcuts();
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(() => {
    if (IS_WIN) app.setAppUserModelId('com.kugoulite.player');
    boot().catch((e) => {
      dialog.showErrorBox('概念播放器启动失败', `${e.message}\n日志：${ensureLogFile()}`);
      app.quit();
    });
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 && currentOrigin) createWindow(currentOrigin);
      else showMainWindow();
    });
  });

  app.on('before-quit', () => {
    quitting = true;
  });
  app.on('will-quit', () => {
    try { globalShortcut.unregisterAll(); } catch {}
    stopServer();
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}