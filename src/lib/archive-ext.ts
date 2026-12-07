/** Fallback backend-previewable archive extensions (mirrors OpenList registered tools, excluding `.dmg`). */
export const DEFAULT_ARCHIVE_EXTS: readonly string[] = [
  '.zip', '.zip.001', '.livp', '.7z', '.7z.001', '.rar', '.part1.rar', '.iso',
  '.tar', '.tar.gz', '.tgz', '.tar.bz2', '.tbz2', '.tar.xz', '.txz', '.tar.zst', '.tzst', '.tar.lz', '.tlz', '.tar.lz4', '.tlz4',
  '.gz', '.bz2', '.xz', '.zst', '.br', '.lz4', '.lz', '.mz', '.sz', '.s2', '.zz',
]

/** True when `name` matches a previewable archive extension (supports compound `.tar.*` and multipart `.zip.001` / `.part1.rar`). */
export function isArchivePreviewable(name: string, dynamicExts?: readonly string[] | null): boolean {
  const lower = name.toLowerCase()
  const list = dynamicExts && dynamicExts.length > 0 ? dynamicExts : DEFAULT_ARCHIVE_EXTS
  for (const raw of list) {
    const ext = raw.startsWith('.') ? raw.toLowerCase() : `.${raw.toLowerCase()}`
    if (ext.length > 1 && lower.length > ext.length && lower.endsWith(ext)) return true
  }
  return false
}
