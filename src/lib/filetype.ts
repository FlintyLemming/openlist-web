/**
 * Label keys passed to `t` by typeLabel (to be added to the dictionaries):
 * type.folder, type.file, type.video, type.audio, type.image,
 * type.archive, type.pdf, type.doc, type.text
 */
import type { Obj } from '~/api/types'
import { extname } from './path'

export type FileKind = 'folder' | 'video' | 'audio' | 'image' | 'archive' | 'pdf' | 'doc' | 'text' | 'other'

const ARCHIVE_EXTS = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'zst', 'iso', 'dmg', 'livp', 'tbz2', 'txz', 'tzst'])
export { DEFAULT_ARCHIVE_EXTS, isArchivePreviewable } from './archive-ext'
const DOC_EXTS = new Set(['md', 'markdown', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'rtf', 'epub'])

export const TEXT_EXTS: ReadonlySet<string> = new Set([
  'txt', 'nfo', 'log', 'json', 'yaml', 'yml', 'xml', 'ini', 'conf', 'cfg', 'toml', 'csv', 'tsv',
  'srt', 'ass', 'ssa', 'vtt', 'lrc', 'html', 'htm', 'css', 'js', 'ts', 'jsx', 'tsx', 'sh', 'py',
  'go', 'rs', 'c', 'h', 'cpp', 'java', 'sql', 'env', 'properties', 'gitignore',
])

type KindInput = Pick<Obj, 'is_dir' | 'type' | 'name'>

export function fileKind(o: KindInput): FileKind {
  if (o.is_dir) return 'folder'
  if (o.type === 2) return 'video'
  if (o.type === 3) return 'audio'
  if (o.type === 5) return 'image'
  const ext = extname(o.name)
  if (ARCHIVE_EXTS.has(ext)) return 'archive'
  if (ext === 'pdf') return 'pdf'
  if (DOC_EXTS.has(ext)) return 'doc'
  if (o.type === 4 || TEXT_EXTS.has(ext)) return 'text'
  return 'other'
}

const KIND_KEY: Record<FileKind, string> = {
  folder: 'type.folder',
  video: 'type.video',
  audio: 'type.audio',
  image: 'type.image',
  archive: 'type.archive',
  pdf: 'type.pdf',
  doc: 'type.doc',
  text: 'type.text',
  other: 'type.file',
}

/** e.g. `MKV 视频`, `Markdown 文档`; folders and extension-less files get the bare label. */
export function typeLabel(o: KindInput, t: (k: string) => string): string {
  const kind = fileKind(o)
  const label = t(KIND_KEY[kind])
  if (kind === 'folder') return label
  const ext = extname(o.name)
  if (!ext) return label
  const name = ext === 'md' || ext === 'markdown' ? 'Markdown' : ext.toUpperCase()
  return `${name} ${label}`
}
