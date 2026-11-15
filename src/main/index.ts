/**
 * 主进程入口。
 *
 * 启动顺序：单实例 → 铺内置内容 → 注册 IPC → 开窗。
 * 窗口用无边框自绘标题栏，视觉完全由前端控制。
 */
import { BrowserWindow, app, shell } from 'electron'
import { join } from 'node:path'
import { seedBuiltin } from './content/loader'
import { seedLexicon } from './content/lexicon'
import { registerIpc } from './ipc/register'
import { handleMediaProtocol, registerMediaScheme } from './media'
import { isDev } from './paths'

const isMac = process.platform === 'darwin'

// 自定义协议必须在 app ready 之前登记权限，否则 <audio> 拿不到
registerMediaScheme()

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    frame: false,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    backgroundColor: '#0a0d14',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  // 外链一律交给系统浏览器，程序内不开新窗口
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (devUrl && url.startsWith(devUrl)) return
    if (url.startsWith('file://')) return
    event.preventDefault()
    if (/^https?:/.test(url)) void shell.openExternal(url)
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (isDev && devUrl) {
    void mainWindow.loadURL(devUrl)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(() => {
    const { copied, updated, migrated } = seedBuiltin()
    if (copied > 0) console.log(`[content] 新铺开 ${copied} 个内置内容包`)
    if (updated > 0) console.log(`[content] 更新 ${updated} 个内置内容包到随包版本`)
    if (migrated > 0) console.log(`[content] 修补 ${migrated} 个旧内容包的字段`)
    seedLexicon()

    handleMediaProtocol()
    registerIpc()
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (!isMac) app.quit()
  })
}
