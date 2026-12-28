'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kgDesktop', {
  isDesktop: true,
  platform: process.platform,
  onTrayCommand: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, command) => {
      try {
        callback(command);
      } catch {}
    };
    ipcRenderer.on('tray:command', listener);
    return () => ipcRenderer.removeListener('tray:command', listener);
  },
  updateTrayState: (state) => {
    try {
      ipcRenderer.send('tray:state', state && typeof state === 'object' ? state : {});
    } catch {}
  },
  getDesktopSettings: () => ipcRenderer.invoke('app:get-desktop-settings'),
  setCloseToTray: (enabled) => ipcRenderer.invoke('app:set-close-to-tray', Boolean(enabled)),
  onDesktopSettings: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, settings) => {
      try {
        callback(settings || {});
      } catch {}
    };
    ipcRenderer.on('desktop:settings', listener);
    return () => ipcRenderer.removeListener('desktop:settings', listener);
  },
  hideToTray: () => ipcRenderer.send('window:hide-to-tray'),
  showWindow: () => ipcRenderer.send('window:show'),
  pickFolder: () => ipcRenderer.invoke('local:pick-folder'),
  setMiniMode: (enabled) => ipcRenderer.invoke('window:set-mini', Boolean(enabled)),
  getMemoryInfo: () => ipcRenderer.invoke('app:get-memory-info'),
  installUpdate: (payload) => ipcRenderer.invoke('update:install', payload && typeof payload === 'object' ? payload : {}),
});