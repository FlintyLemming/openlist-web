import type { TaskType } from '~/api/task'
import { basename, decodePath, joinPath, normalizePath } from './path'

export type ParsedTask =
  | { kind: 'download'; url: string; dst: string }
  | { kind: 'transfer'; src: string; dst: string; uuid: string | null; group: string | null }
  | { kind: 'stream'; name: string; url: string; dst: string }
  | { kind: 'copy' | 'move' | 'merge'; src: string; dst: string }
  | { kind: 'decompress'; src: string; inner: string; dst: string }
  | { kind: 'upload'; name: string; dst: string }
  | { kind: 'raw'; name: string }

const RE_DOWNLOAD = /^download (.+?) to \((.*)\)$/s
const RE_TRANSFER = /^transfer \[([^\]]*)\]\((.*)\) to \[([^\]]*)\]\((.*)\)$/s
const RE_STREAM = /^upload \[(.*)\]\((.*)\) to \[([^\]]*)\]\((.*)\)$/s
const RE_COPY_MOVE = /^(copy|merge|move) \[([^\]]*)\]\((.*)\) to \[([^\]]*)\]\((.*)\)$/s
const RE_DECOMPRESS = /^decompress \[([^\]]*)\]\((.*)\)\[(.*)\] to \[([^\]]*)\]\((.*)\)$/s
const RE_UPLOAD = /^upload (.+) to \[([^\]]*)\]\((.*)\)$/s
const RE_UUID = /[\\/]([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})[\\/](.+)$/i

const PASS_MARKER = ' with password <'

export function redactTaskName(type: TaskType, name: string): string {
  if (type !== 'decompress') return name
  const i = name.indexOf(PASS_MARKER)
  return i === -1 ? name : name.slice(0, i)
}

export function parseTaskName(type: TaskType, name: string): ParsedTask {
  if (type === 'offline_download') {
    const m = RE_DOWNLOAD.exec(name)
    if (m) return { kind: 'download', url: m[1], dst: m[2] }
  } else if (type === 'offline_download_transfer') {
    const t = RE_TRANSFER.exec(name)
    if (t) {
      const src = t[1] ? joinPath(t[1], t[2]) : t[2]
      const dst = joinPath(t[3], t[4])
      const u = RE_UUID.exec(src)
      const uuid = u ? u[1] : null
      const group = u ? u[2].split(/[\\/]/)[0] || null : null
      return { kind: 'transfer', src, dst, uuid, group }
    }
    const s = RE_STREAM.exec(name)
    if (s) return { kind: 'stream', name: s[1], url: s[2], dst: joinPath(s[3], s[4]) }
  } else if (type === 'copy' || type === 'move') {
    const m = RE_COPY_MOVE.exec(name)
    if (m) {
      const op = m[1] as 'copy' | 'merge' | 'move'
      const ok = type === 'copy' ? op === 'copy' || op === 'merge' : op === 'move'
      if (ok) return { kind: op, src: joinPath(m[2], m[3]), dst: joinPath(m[4], m[5]) }
    }
  } else if (type === 'decompress') {
    const clean = redactTaskName('decompress', name)
    const m = RE_DECOMPRESS.exec(clean)
    if (m) return { kind: 'decompress', src: joinPath(m[1], m[2]), inner: m[3], dst: joinPath(m[4], m[5]) }
    return { kind: 'raw', name: clean }
  } else if (type === 'upload' || type === 'decompress_upload') {
    const m = RE_UPLOAD.exec(name)
    if (m) return { kind: 'upload', name: m[1], dst: joinPath(m[2], m[3]) }
  }
  return { kind: 'raw', name: redactTaskName(type, name) }
}

function downloadTitle(url: string): string {
  if (url.toLowerCase().startsWith('magnet:?')) {
    const dn = new URLSearchParams(url.slice(url.indexOf('?') + 1)).get('dn')
    return dn || url
  }
  if (/^https?:\/\//i.test(url)) {
    try {
      const { pathname } = new URL(url)
      if (!pathname || pathname.endsWith('/')) return url
      const seg = pathname.slice(pathname.lastIndexOf('/') + 1)
      return seg ? decodePath(seg) : url
    } catch {
      return url
    }
  }
  return url
}

export function taskTitle(p: ParsedTask): string {
  switch (p.kind) {
    case 'download':
      return downloadTitle(p.url)
    case 'transfer': {
      const parts = p.src.split(/[\\/]/).filter(Boolean)
      return parts.at(-1) ?? p.src
    }
    case 'copy':
    case 'move':
    case 'merge':
    case 'decompress':
      return basename(p.src)
    case 'stream':
    case 'upload':
    case 'raw':
      return p.name
  }
}

export function taskDest(p: ParsedTask): string | null {
  return p.kind === 'raw' ? null : p.dst
}

export function taskUrl(p: ParsedTask): string | null {
  return p.kind === 'download' || p.kind === 'stream' ? p.url : null
}

export function belowBase(serverPath: string, base: string): string | null {
  const b = normalizePath(base)
  const p = normalizePath(serverPath)
  if (b === '/') return p
  if (p === b) return '/'
  if (p.startsWith(b + '/')) return p.slice(b.length)
  return null
}
