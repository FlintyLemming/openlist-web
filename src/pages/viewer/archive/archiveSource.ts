import { archiveInnerUrl, isNoSeekArchiveUrl, normalizeInnerPath } from '~/api/archive'
import { fetchOk } from '~/api/raw'
import type { FsGetData, Obj } from '~/api/types'
import { TEXT_EXTS } from '~/lib/filetype'
import { basename, extname } from '~/lib/path'
import type { ViewerSource } from '../source'

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif', 'jfif'])
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mkv', 'mov', 'avi', 'm4v', 'ogv', 'ts', 'flv'])
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus', 'wma'])

/** Fills in missing OpenList `type` codes when an archive entry reports `type: 0`. */
export function inferArchiveObjType(o: Obj): Obj {
  if (o.is_dir || o.type !== 0) return o
  const ext = extname(o.name)
  if (!ext) return o
  if (IMAGE_EXTS.has(ext)) return { ...o, type: 5 }
  if (VIDEO_EXTS.has(ext)) return { ...o, type: 2 }
  if (AUDIO_EXTS.has(ext)) return { ...o, type: 3 }
  if (TEXT_EXTS.has(ext)) return { ...o, type: 4 }
  return o
}

/** Synthesizes `FsGetData` for an inner archive file (zero extra `/fs/get` call, `related: null` so `subs.ts` never hits `/p`). */
export function innerFileData(o: Obj, directUrl: string): FsGetData {
  return {
    ...inferArchiveObjType(o),
    raw_url: directUrl,
    readme: '',
    header: '',
    provider: 'archive',
    related: null,
  }
}

export interface ArchiveViewerSourceOpts {
  metaRawUrl: string
  metaSign: string
  archivePass: string
  sharePwd?: string
  listing: () => readonly Obj[]
  noSeekHint?: string
}

/**
 * `ViewerSource` for previewing files extracted from inside an archive.
 * - Direct element loads (`<img>`/`<video>`/`<audio>`/Download) use `meta.raw_url` (`/ae`, `/ad`, `/sad`).
 * - JS byte fetches (`TextView`, `MarkdownView`, `PdfView`) rewrite `/ad/` → `/ap/` to stay same-origin and avoid CORS.
 * - Strictly read-only (`writable: false`), no `videoPreview` (never invokes Aliyun transcode on archive path),
 *   no `openInTab` (inner paths have no app route), and sets `archivePass` / `noSeek` for downstream safety guards.
 */
export function createArchiveViewerSource(o: ArchiveViewerSourceOpts): ViewerSource {
  const direct = (innerPath: string) =>
    archiveInnerUrl(o.metaRawUrl, o.metaSign, innerPath, o.archivePass, { mode: 'direct', sharePwd: o.sharePwd })
  const proxied = (innerPath: string) =>
    archiveInnerUrl(o.metaRawUrl, o.metaSign, innerPath, o.archivePass, { mode: 'proxy', sharePwd: o.sharePwd })
  const noSeek = isNoSeekArchiveUrl(o.metaRawUrl)
  const listed = (innerPath: string) => {
    const name = basename(normalizeInnerPath(innerPath))
    const found = o.listing().find((item) => !item.is_dir && item.name === name)
    return found ? inferArchiveObjType(found) : undefined
  }
  return {
    async get(innerPath) {
      const found = listed(innerPath) ?? {
        name: basename(normalizeInnerPath(innerPath)),
        size: 0,
        is_dir: false,
        modified: '',
        created: '',
        sign: '',
        thumb: '',
        type: 0,
      }
      return { code: 200, message: 'success', data: innerFileData(found, direct(innerPath)) }
    },
    async bytes(innerPath, _d, signal) {
      const r = await fetchOk(proxied(innerPath), { cache: 'no-cache', signal })
      return r.arrayBuffer()
    },
    link: (innerPath) => direct(innerPath),
    listing: () => o.listing().map(inferArchiveObjType),
    listed,
    writable: false,
    details: false,
    paged: false,
    openInTab: false,
    inArchive: true,
    archivePass: o.archivePass,
    noSeek,
    noSeekHint: noSeek ? o.noSeekHint : undefined,
  }
}
