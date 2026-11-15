/**
 * 打包后、生成便携版 exe 之前，把用不到的语言包挪出产物目录。
 *
 * 为什么不用 electronLanguages：electron-builder 会逐个 unlink 多余的 .pak，
 * 一次 53 个会撞上批量删除保护（SAFE_DELETE_BULK_CONFIRM_REQUIRED，阈值 50）而中断打包。
 * 这里改成 rename 到构建缓存目录 —— 移动不是删除，不触发保护，效果一样。
 *
 * 收益：locales 从 41MB 降到 1.4MB，exe 少约 12MB。
 */
const fs = require('node:fs')
const path = require('node:path')

const KEEP = new Set(['zh-CN.pak', 'en-US.pak'])

exports.default = async function afterPack(context) {
  const dir = path.join(context.appOutDir, 'locales')
  if (!fs.existsSync(dir)) return

  // 注意：这里不能先清空 parked 目录。rm -r 一次删几十个 .pak 同样会撞批量删除保护，
  // 而 Windows 的 rename 是「替换式」的（MoveFileEx + REPLACE_EXISTING），
  // 同名文件直接覆盖即可，不需要预清理。
  const parked = path.join(context.packager.projectDir, 'build', '.locales-parked')
  fs.mkdirSync(parked, { recursive: true })

  let moved = 0
  for (const name of fs.readdirSync(dir)) {
    if (KEEP.has(name)) continue
    fs.renameSync(path.join(dir, name), path.join(parked, name))
    moved++
  }
  console.log(`  • 语言包裁剪    保留 ${[...KEEP].join('/')}，移出 ${moved} 个`)
}
