'use strict';

/**
 * Kugou Lite Player —— Electron 主进程
 * 启动流程：选一个本机空闲端口 → 用 Electron 自带 Node 运行 server/index.cjs（内部再拉起 KuGouMusicApi）
 * → 轮询本地服务就绪 → BrowserWindow 加载 http://127.0.0.1:<port>/。
 * 打包时关闭 asar（见 package.json build.asar=false），让子进程能直接从真实文件系统读取内置接口源码。
 */

const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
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

let mainWindow = null;
let serverProc = null;
let logStream = null;
let quitting = false;
let currentOrigin = '';
let logFile = '';

function ensureLogFile() {
  if (logFile) return logFile;
  const dir = path.join(app.getPath('userData'), 'logs');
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
  if (app.isPackaged) return path.join(app.getPath('userData'), 'data');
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

async function boot() {
  setupMenu();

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
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    if (IS_WIN) app.setAppUserModelId('com.kugoulite.player');
    boot().catch((e) => {
      dialog.showErrorBox('概念播放器启动失败', `${e.message}\n日志：${ensureLogFile()}`);
      app.quit();
    });
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 && currentOrigin) createWindow(currentOrigin);
    });
  });

  app.on('before-quit', () => {
    quitting = true;
  });
  app.on('will-quit', () => {
    stopServer();
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}