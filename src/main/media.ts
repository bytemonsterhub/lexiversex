/**
 * 内置音频的读取通道。
 *
 * 渲染层是 file://（开发时是 http://localhost），直接引用磁盘路径会被 CSP
 * 的 `default-src 'self'` 拦掉，而且 file:// 下 <audio> 的 seek 行为不稳定。
 * 所以注册一个只读的自定义协议，把 `lexi-audio://f/<name>` 映射到
 * `builtin/audio/<name>`，用户自己放进 `data/audio/` 的录音也走同一条通道。
 * 支持 mp3 与 ogg/opus。
 *
 * 必须实现 Range：拖动进度条时 Chromium 会发 `Range: bytes=...`，
 * 不回 206 就只能从头播，拖动会失效。
 */
import { app, protocol } from 'electron'
import { createReadStream, existsSync, statSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { dataRoot } from './paths'

export const MEDIA_SCHEME = 'lexi-audio'

/** 随包携带的音频目录（打包后在 resources/builtin/audio） */
export function builtinAudioDir(): string {
  const base = app.isPackaged ? process.resourcesPath : app.getAppPath()
  return join(base, 'builtin', 'audio')
}

/** 按需下载 / 用户自备的录音目录：与 user/ 同级，删掉即清缓存，不影响答题记录 */
export function downloadedAudioDir(): string {
  const dir = join(dataRoot(), 'audio')
  mkdirSync(dir, { recursive: true })
  return dir
}

/**
 * 必须在 app ready 之前调用。
 * `stream: true` 让响应可以按流返回，大文件不会一次性进内存。
 */
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MEDIA_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
        bypassCSP: false
      }
    }
  ])
}

/** 支持的音频容器 */
const MIME_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg'
}

/** 只允许取音频目录下的已知格式，避免通过路径穿越读到别的文件 */
function resolveTrack(pathname: string): { file: string; mime: string } | null {
  const name = decodeURIComponent(pathname).replace(/^\/+/, '')
  if (!/^[a-z0-9][a-z0-9-]*\.(mp3|ogg)$/i.test(name)) return null
  const mime = MIME_BY_EXT[name.slice(name.lastIndexOf('.') + 1).toLowerCase()]
  if (!mime) return null
  // 内置优先，其次按需下载目录：后者覆盖不了前者，也删不掉内置
  for (const dir of [builtinAudioDir(), downloadedAudioDir()]) {
    const file = join(dir, name)
    if (existsSync(file)) return { file, mime }
  }
  return null
}

export function handleMediaProtocol(): void {
  protocol.handle(MEDIA_SCHEME, (request) => {
    const track = resolveTrack(new URL(request.url).pathname)
    if (!track) return new Response('not found', { status: 404 })
    const { file, mime } = track

    const size = statSync(file).size
    const range = request.headers.get('range')
    const base = {
      'content-type': mime,
      'accept-ranges': 'bytes',
      'cache-control': 'no-cache'
    }

    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range)
      const start = m && m[1] ? Number(m[1]) : 0
      const end = m && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
      if (Number.isNaN(start) || start >= size) {
        return new Response('range not satisfiable', {
          status: 416,
          headers: { 'content-range': `bytes */${size}` }
        })
      }
      const stream = createReadStream(file, { start, end })
      return new Response(Readable.toWeb(stream) as ReadableStream, {
        status: 206,
        headers: {
          ...base,
          'content-range': `bytes ${start}-${end}/${size}`,
          'content-length': String(end - start + 1)
        }
      })
    }

    const stream = createReadStream(file)
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      status: 200,
      headers: { ...base, 'content-length': String(size) }
    })
  })
}

/** 渲染层用来拼 URL，两端保持一致 */
export function trackUrl(name: string): string {
  return `${MEDIA_SCHEME}://f/${name}`
}
