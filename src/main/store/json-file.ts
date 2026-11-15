/**
 * 极简 JSON 持久化。
 *
 * 刻意不用 better-sqlite3 这类原生模块：它要 node-gyp 编译，而打包机器的
 * 工具链不保证有 MSVC，商业分发时不希望「装不上就崩」。
 * 本应用的数据量级（几千条答题记录 + 若干内容包）用 JSON 完全够，
 * 而且文件是透明的 —— 用户备份就是拷一个目录。
 *
 * 写入用「临时文件 + rename」保证原子：断电或杀进程时不会留下半截 JSON。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export function readJson<T>(file: string, fallback: T): T {
  try {
    if (!existsSync(file)) return fallback
    const raw = readFileSync(file, 'utf8').trim()
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch (err) {
    // 文件损坏不能拖垮启动，退化成默认值记日志即可
    console.error(`[store] 读取失败，使用默认值: ${file}`, err)
    return fallback
  }
}

export function writeJson(file: string, data: unknown): void {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = join(dirname(file), `.${Date.now()}-${Math.random().toString(36).slice(2)}.tmp`)
  writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
  renameSync(tmp, file)
}
