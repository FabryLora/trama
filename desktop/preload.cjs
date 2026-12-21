const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('trama', {
  load: (backup = false) => ipcRenderer.invoke('trama:load', backup),
  save: (data, restore = false) => ipcRenderer.invoke('trama:save', data, restore),
  export: (data, name) => ipcRenderer.invoke('trama:export', data, name),
  import: () => ipcRenderer.invoke('trama:import'),
  imageSource: (file) => ipcRenderer.invoke('trama:image-source', webUtils.getPathForFile(file)),
  saveImage: (src, title) => ipcRenderer.invoke('trama:save-image', src, title),
  locateImage: (files, reveal) => ipcRenderer.invoke('trama:locate-image', files, reveal),
  storeVideo: (file) => ipcRenderer.invoke('trama:store-video', webUtils.getPathForFile(file)),
  importVideo: (data) => ipcRenderer.invoke('trama:import-video', data),
  linkPreview: (url) => ipcRenderer.invoke('trama:link-preview', url),
  openLink: (url) => ipcRenderer.invoke('trama:open-link', url),
  copyTasks: (value) => ipcRenderer.invoke('trama:copy-tasks', value),
  copyCode: (value) => ipcRenderer.invoke('trama:copy-code', value),
  copyColor: (value) => ipcRenderer.invoke('trama:copy-color', value),
  setTheme: (theme, scale) => ipcRenderer.invoke('trama:set-theme', theme, scale),
  codexCatalog: () => ipcRenderer.invoke('trama:codex-catalog'),
  codexConnect: () => ipcRenderer.invoke('trama:codex-connect'),
  codexCancelLogin: () => ipcRenderer.invoke('trama:codex-cancel-login'),
  codexImage: (request) => ipcRenderer.invoke('trama:codex-image', request),
  codexCancelImage: (id) => ipcRenderer.invoke('trama:codex-cancel-image', id),
});
