const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('nimbo', {
  getActiveWheel: () => ipcRenderer.invoke('get-active-wheel'),
  getWheelsConfig: () => ipcRenderer.invoke('get-wheels-config'),
  saveWheelsConfig: (wheels) => ipcRenderer.invoke('save-wheels-config', wheels),
  getTheme: () => ipcRenderer.invoke('get-theme'),
  setTheme: (theme) => ipcRenderer.invoke('set-theme', theme),
  getWheelSize: () => ipcRenderer.invoke('get-wheel-size'),
  setWheelSize: (size) => ipcRenderer.invoke('set-wheel-size', size),
  scanApps: () => ipcRenderer.invoke('scan-apps'),
  pickAppFile: () => ipcRenderer.invoke('pick-app-file'),
  appFromPath: (filePath) => ipcRenderer.invoke('app-from-path', filePath),
  // Un File soltado en la ventana ya no lleva .path (Electron lo quito): la
  // ruta real solo se puede sacar aqui, desde el preload.
  pathForFile: (file) => webUtils.getPathForFile(file),
  missingPaths: (paths) => ipcRenderer.invoke('missing-paths', paths),
  setSettingsDirty: (dirty) => ipcRenderer.send('settings-dirty', dirty),
  checkShortcut: (accelerator) => ipcRenderer.invoke('check-shortcut', accelerator),
  pickIconFile: () => ipcRenderer.invoke('pick-icon-file'),
  fetchIconUrl: (url) => ipcRenderer.invoke('fetch-icon-url', url),
  fetchFavicon: (url) => ipcRenderer.invoke('fetch-favicon', url),
  exportWheel: (wheel) => ipcRenderer.invoke('export-wheel', wheel),
  importWheels: (existingNames) => ipcRenderer.invoke('import-wheels', existingNames),
  getAutostart: () => ipcRenderer.invoke('get-autostart'),
  setAutostart: (enabled) => ipcRenderer.invoke('set-autostart', enabled),
  launchApp: (execPath, toggleClose, args) => ipcRenderer.invoke('launch-app', execPath, toggleClose, args),
  openLink: (url) => ipcRenderer.invoke('open-link', url),
  runScript: (command) => ipcRenderer.invoke('run-script', command),
  testScript: (command) => ipcRenderer.invoke('test-script', command),
  closeRadial: () => ipcRenderer.invoke('close-radial'),
  openSettings: () => ipcRenderer.invoke('open-settings'),
});
