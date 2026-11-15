/**
 * 数据目录解析。
 *
 * 三种运行形态下数据要落在不同位置，且必须保证「换版本不丢数据」：
 *
 * 1. 开发（electron-vite dev）：项目根 `data/`
 * 2. portable 单文件 exe：**真实 exe 所在目录** `data/`。
 *    electron-builder 的 portable 目标会把程序解压到 `%TEMP%\<guid>` 再运行，
 *    此时 `app.getPath('exe')` 指向临时目录，照它算数据目录会让每次启动都丢数据；
 *    必须读 `PORTABLE_EXECUTABLE_DIR`（打包器注入，指向原始 exe 目录）。
 * 3. 安装版 / 目录不可写（如装在 Program Files）：降级到 `app.getPath('userData')`。
 */
import { app } from 'electron'
import { constants, accessSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const isDev = !app.isPackaged

function ensureWritable(dir: string): boolean {
  try {
    mkdirSync(dir, { recursive: true })
    accessSync(dir, constants.W_OK)
    return true
  } catch {
    return false
  }
}

let cachedRoot: string | null = null

export function dataRoot(): string {
  if (cachedRoot) return cachedRoot

  if (isDev) {
    cachedRoot = join(app.getAppPath(), 'data')
    ensureWritable(cachedRoot)
    return cachedRoot
  }

  const portable = process.env.PORTABLE_EXECUTABLE_DIR
  const beside = portable
    ? join(portable, 'data')
    : join(dirname(app.getPath('exe')), 'data')

  if (ensureWritable(beside)) {
    cachedRoot = beside
    return cachedRoot
  }

  cachedRoot = join(app.getPath('userData'), 'data')
  ensureWritable(cachedRoot)
  return cachedRoot
}

/** 题库内容包目录：每个 *.json 就是一个内容包 */
export function contentDir(): string {
  const dir = join(dataRoot(), 'content')
  ensureWritable(dir)
  return dir
}

/** 用户数据目录：答题记录、错题、收藏、笔记、设置 */
export function userDir(): string {
  const dir = join(dataRoot(), 'user')
  ensureWritable(dir)
  return dir
}
