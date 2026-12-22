import type { Obj } from '~/api/types'
import { isArchivePreviewable } from '~/lib/archive-ext'
import { TEXT_EXTS } from '~/lib/filetype'
import { fillUrlTemplate } from '~/lib/links'
import { extname } from '~/lib/path'

export type ViewKind = 'image' | 'video' | 'audio' | 'markdown' | 'text' | 'html' | 'pdf' | 'office' | 'archive' | 'iframe' | 'none'

/** Documents rendered here in the browser; the older doc and ppt still need a custom preview (an online service). */
const OFFICE = { docx: 'word', xlsx: 'sheet', xlsm: 'sheet', xls: 'sheet', pptx: 'slides' } as const
export type OfficeKind = (typeof OFFICE)[keyof typeof OFFICE]
export const officeKind = (name: string): OfficeKind | null => {
  const ext = extname(name)
  return Object.hasOwn(OFFICE, ext) ? OFFICE[ext as keyof typeof OFFICE] : null
}

export interface ViewKindOpts {
  canArchive?: boolean
  inArchive?: boolean
  archiveExts?: readonly string[] | null
}

/** One entry of the `iframe_previews` setting that applies to a file: a name and its URL template. */
export interface IframePreview {
  name: string
  template: string
}

const REGEX_KEY = /^\/(.*)\/([a-z]*)$/

function keyMatches(key: string, ext: string): boolean {
  const re = REGEX_KEY.exec(key.trim())
  if (re) {
    try {
      return new RegExp(re[1]!, re[2]).test(ext)
    } catch {
      return false // a bad pattern in the setting matches nothing
    }
  }
  return !!ext && key.split(',').some((k) => k.trim().toLowerCase() === ext)
}

/**
 * The custom previews for `filename` from the `iframe_previews` setting, e.g.
 * `{"doc,docx": {"Microsoft": "https://…$e_url"}}`. Keys are comma-separated extensions or, as in the old frontend,
 * a `/regex/flags` tested against the extension. Malformed settings give no previews.
 */
export function parseIframePreviews(json: string, filename: string): IframePreview[] {
  let rec: unknown
  try {
    rec = JSON.parse(json)
  } catch {
    return []
  }
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return []
  const ext = extname(filename)
  const out: IframePreview[] = []
  for (const [key, group] of Object.entries(rec)) {
    if (!group || typeof group !== 'object' || !keyMatches(key, ext)) continue
    for (const [name, template] of Object.entries(group)) if (typeof template === 'string' && template) out.push({ name, template })
  }
  return out
}

/** Which view shows `o` (spec §9.2): media by type, then Markdown, HTML, PDF, Office, text/code, and (when permitted) archives. */
export function viewKindOf(
  o: Pick<Obj, 'name' | 'type'>,
  iframes: readonly IframePreview[],
  opts?: ViewKindOpts,
): ViewKind {
  if (o.type === 5) return 'image'
  if (o.type === 2) return 'video'
  if (o.type === 3) return 'audio'
  const ext = extname(o.name)
  if (ext === 'md' || ext === 'markdown') return 'markdown'
  if (ext === 'html' || ext === 'htm') return 'html'
  if (ext === 'pdf') return 'pdf'
  if (officeKind(o.name)) return 'office'
  if (o.type === 4 || TEXT_EXTS.has(ext)) return 'text'
  if (opts?.canArchive && !opts.inArchive && isArchivePreviewable(o.name, opts.archiveExts)) return 'archive'
  return iframes.length ? 'iframe' : 'none'
}

/** The view a file opens in: a new text file goes straight to the editor whatever its name (Markdown keeps its preview). */
export function openKind(k: ViewKind, edit: boolean): ViewKind {
  return edit && k !== 'markdown' ? 'text' : k
}

/** The file `delta` steps from `current` in `objs`, skipping folders; null past either end. */
export function neighbor(objs: readonly Obj[], current: string, delta: 1 | -1): Obj | null {
  const i = objs.findIndex((o) => o.name === current)
  if (i < 0) return null
  for (let j = i + delta; j >= 0 && j < objs.length; j += delta) if (!objs[j]!.is_dir) return objs[j]!
  return null
}

/**
 * The address of a custom preview: the admin's template filled like the old frontend's `convertURL` (`$name` gets the
 * encoded file name). Only http(s) pages, absolute or relative to this site, may be framed.
 */
export function frameUrl(template: string, v: { url: string; durl: string; name: string }): string | null {
  const src = fillUrlTemplate(template, { url: v.url, durl: v.durl, name: encodeURIComponent(v.name) })
  return webPage(src) ? src : null
}

/**
 * True when a frame may show `src`: an http(s) page, absolute or relative to this site. Anything else (javascript:,
 * data:, with the control characters and tabs a browser strips first) would run in, or as, the app's own page. The URL
 * parser decides, the way the browser will read it.
 */
export function webPage(src: string): boolean {
  try {
    const u = new URL(src, location.href)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

/** The next file after `current` whose type is `type` (3: audio), skipping others; null when none follows. */
export function nextOfType(objs: readonly Obj[], current: string, type: number): Obj | null {
  const i = objs.findIndex((o) => o.name === current)
  return i < 0 ? null : (objs.slice(i + 1).find((o) => !o.is_dir && o.type === type) ?? null)
}
