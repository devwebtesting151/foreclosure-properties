import { app, shell, BrowserWindow, ipcMain, dialog } from 'electron'
import { join } from 'path'
import { writeFile } from 'fs/promises'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { CATALOG } from './catalog'
import { runJob, toCsv } from './scraper'

let mainWindow = null
let activeRun = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f5f6f8',
    title: 'Property Data Hub',
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow.show())
  mainWindow.on('closed', () => {
    if (activeRun) {
      activeRun.cancelled = true
      activeRun.browser?.close().catch(() => {})
    }
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// ------------------------------------------------------------------
// IPC
// ------------------------------------------------------------------
ipcMain.handle('catalog:get', () => CATALOG)

ipcMain.handle('scrape:start', (_e, job) => {
  if (activeRun) return { ok: false, error: 'A run is already in progress.' }

  const ctrl = { cancelled: false, browser: null }
  activeRun = ctrl

  const emit = (evt) => {
    if (evt.type === 'done' && activeRun === ctrl) activeRun = null
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('scrape:event', evt)
  }

  runJob(job, emit, ctrl).catch((err) => {
    emit({ type: 'log', level: 'error', message: err.message, ts: Date.now() })
    emit({ type: 'done', status: 'failed', error: err.message, count: 0, failures: 0, durationMs: 0 })
  })
  return { ok: true }
})

ipcMain.handle('scrape:cancel', async () => {
  if (!activeRun) return { ok: false }
  activeRun.cancelled = true
  try {
    await activeRun.browser?.close()
  } catch (e) {}
  return { ok: true }
})

ipcMain.handle('export:save', async (_e, { format, records }) => {
  const stamp = new Date().toISOString().slice(0, 10)
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: `property-data-${stamp}.${format}`,
    filters: [
      format === 'csv'
        ? { name: 'CSV (Excel compatible)', extensions: ['csv'] }
        : { name: 'JSON', extensions: ['json'] }
    ]
  })
  if (canceled || !filePath) return { ok: false, canceled: true }

  const content =
    format === 'csv'
      ? '\uFEFF' + toCsv(records.map((r) => ({ source: r.sourceName, ...r.data })))
      : JSON.stringify(records, null, 2)

  await writeFile(filePath, content, 'utf8')
  return { ok: true, filePath }
})

ipcMain.handle('shell:reveal', (_e, p) => shell.showItemInFolder(p))
ipcMain.handle('shell:open', (_e, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) shell.openExternal(url)
})

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.propertydatahub.app')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})