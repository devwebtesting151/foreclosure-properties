import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

const api = {
  getCatalog: () => ipcRenderer.invoke('catalog:get'),
  startScrape: (job) => ipcRenderer.invoke('scrape:start', job),
  cancelScrape: () => ipcRenderer.invoke('scrape:cancel'),
  exportRecords: (format, records) => ipcRenderer.invoke('export:save', { format, records }),
  revealFile: (path) => ipcRenderer.invoke('shell:reveal', path),
  openExternal: (url) => ipcRenderer.invoke('shell:open', url),
  onScrapeEvent: (cb) => {
    const handler = (_e, evt) => cb(evt)
    ipcRenderer.on('scrape:event', handler)
    return () => ipcRenderer.removeListener('scrape:event', handler)
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  window.electron = electronAPI
  window.api = api
}