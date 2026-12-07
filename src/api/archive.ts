import { appConfig } from '~/config'
import { get, post, type Resp } from './http'
import type { Obj } from './types'

export interface ArchiveContentNode {
  name: string
  size: number
  is_dir: boolean
  modified?: string
  created?: string
  type?: number
  children?: ArchiveContentNode[] | null
}

export interface ArchiveSortHint {
  order_by?: string
  order_direction?: string
  extract_folder?: string
}

export interface ArchiveMetaData {
  comment: string
  encrypted: boolean
  content: ArchiveContentNode[] | null
  sort?: ArchiveSortHint
  raw_url: string
  sign: string
}

export interface ArchiveListData {
  content: Obj[] | null
  total: number
}

export interface ArchiveDirEntry {
  objs: Obj[]
  loaded: boolean
}

/** OpenList returns JSON envelope `code: 202` when an archive requires (or rejected) a password. */
export class ArchivePasswordError extends Error {
  override name = 'ArchivePasswordError'
  readonly code = 202
  constructor(message = 'wrong archive password') {
    super(message)
  }
}

export interface ArchiveCallOpts {
  signal?: AbortSignal
  anonymous?: boolean
}

let cachedExts: string[] | null = null
let inflightExts: Promise<string[] | null> | null = null

/** Clears the session cache for `/api/public/archive_extensions` (for tests). */
export function resetArchiveExtensionsCache(): void {
  cachedExts = null
  inflightExts = null
}

/**
 * Queries `/api/public/archive_extensions` lazily and caches the list for the session.
 * Returns `[]` on 404 (pre-v3.42 backends so callers fall back to defaults without retrying),
 * and `null` on transient network/5xx failures without caching.
 */
export async function fsArchiveExtensions(): Promise<string[] | null> {
  if (cachedExts !== null) return cachedExts
  if (inflightExts) return inflightExts
  const p = (inflightExts = get<string[]>('/public/archive_extensions', { anonymous: true, skipAuthRedirect: true })
    .then((r) => {
      if (r.code === 200 && Array.isArray(r.data)) {
        cachedExts = r.data.filter((x): x is string => typeof x === 'string' && x.length > 0)
        return cachedExts
      }
      if (r.code === 404) {
        cachedExts = []
        return cachedExts
      }
      return null
    })
    .finally(() => {
      if (inflightExts === p) inflightExts = null
    }))
  return p
}

export async function fsArchiveMeta(
  path: string,
  password = '',
  archivePass = '',
  refresh = false,
  opts?: ArchiveCallOpts,
): Promise<Resp<ArchiveMetaData>> {
  const r = await post<ArchiveMetaData>(
    '/fs/archive/meta',
    { path, password, archive_pass: archivePass, refresh },
    { ...(opts?.signal ? { signal: opts.signal } : {}), ...(opts?.anonymous ? { anonymous: true } : {}) },
  )
  if (r.code === 202) throw new ArchivePasswordError(r.message)
  return r
}

export async function fsArchiveList(
  path: string,
  password = '',
  archivePass = '',
  innerPath = '/',
  refresh = false,
  opts?: ArchiveCallOpts,
): Promise<Resp<ArchiveListData>> {
  const r = await post<ArchiveListData>(
    '/fs/archive/list',
    { path, password, archive_pass: archivePass, inner_path: normalizeInnerPath(innerPath), page: 1, per_page: 0, refresh },
    { ...(opts?.signal ? { signal: opts.signal } : {}), ...(opts?.anonymous ? { anonymous: true } : {}) },
  )
  if (r.code === 202) throw new ArchivePasswordError(r.message)
  return r
}

/**
 * Normalizes an inner archive path: strips NUL bytes, converts `\` to `/`, removes `.`,
 * and clamps `..` so traversal segments can never escape the archive root `/`.
 */
export function normalizeInnerPath(raw: string): string {
  const cleaned = raw.replace(/\0/g, '').replace(/\\/g, '/')
  const stack: string[] = []
  for (const seg of cleaned.split('/')) {
    if (!seg || seg === '.') continue
    if (seg === '..') {
      stack.pop()
      continue
    }
    stack.push(seg)
  }
  return '/' + stack.join('/')
}

/** Safely joins an inner folder path and a child segment. */
export function joinInnerPath(dir: string, name: string): string {
  const base = normalizeInnerPath(dir)
  const cleanName = name.replace(/\0/g, '').replace(/\\/g, '/')
  return normalizeInnerPath(base === '/' ? cleanName : `${base}/${cleanName}`)
}

function makeObj(name: string, n: Partial<ArchiveContentNode>, isDir: boolean): Obj {
  return {
    name,
    size: isDir ? 0 : Math.max(0, Number(n.size) || 0),
    is_dir: isDir,
    modified: n.modified ?? '',
    created: n.created ?? '',
    sign: '',
    thumb: '',
    type: isDir ? 1 : Number(n.type) || 0,
  }
}

/**
 * Indexes `meta.content` into a `Map<dirPath, ArchiveDirEntry>` (never plain `{}` to avoid prototype pollution).
 * Returns an empty map when `nodes === null` (e.g. ISO9660, requiring lazy `fsArchiveList('/')`).
 * Subfolders with `children === null` are recorded with `loaded: false` so entering them triggers `fsArchiveList`.
 */
export function indexArchiveTree(nodes: readonly ArchiveContentNode[] | null | undefined): Map<string, ArchiveDirEntry> {
  const dirs = new Map<string, Map<string, Obj>>()
  const loaded = new Map<string, boolean>()

  if (!nodes) return new Map()

  const ensureDir = (p: string, isLoaded: boolean) => {
    if (!dirs.has(p)) dirs.set(p, new Map())
    if (isLoaded) loaded.set(p, true)
    else if (!loaded.has(p)) loaded.set(p, false)
  }

  const walk = (parent: string, list: readonly ArchiveContentNode[]) => {
    ensureDir(parent, true)
    for (const node of list) {
      const cleaned = (node.name ?? '').replace(/\0/g, '').replace(/\\/g, '/')
      const segs: string[] = []
      for (const s of cleaned.split('/')) {
        if (!s || s === '.') continue
        if (s === '..') {
          segs.pop()
          continue
        }
        segs.push(s)
      }
      if (!segs.length) continue

      let curParent = parent
      for (let i = 0; i < segs.length - 1; i++) {
        const seg = segs[i]!
        ensureDir(curParent, true)
        const bucket = dirs.get(curParent)!
        if (!bucket.has(seg)) bucket.set(seg, makeObj(seg, {}, true))
        curParent = curParent === '/' ? `/${seg}` : `${curParent}/${seg}`
        ensureDir(curParent, true)
      }

      const leaf = segs[segs.length - 1]!
      ensureDir(curParent, true)
      const isDir = Boolean(node.is_dir)
      dirs.get(curParent)!.set(leaf, makeObj(leaf, node, isDir))
      if (isDir) {
        const childPath = curParent === '/' ? `/${leaf}` : `${curParent}/${leaf}`
        if (Array.isArray(node.children)) walk(childPath, node.children)
        else ensureDir(childPath, false)
      }
    }
  }

  walk('/', nodes)

  const out = new Map<string, ArchiveDirEntry>()
  for (const [p, bucket] of dirs) {
    out.set(p, { objs: [...bucket.values()], loaded: Boolean(loaded.get(p)) })
  }
  return out
}

function resolveApiBase(): { baseUrl: URL; prefix: string } {
  const fallback =
    typeof location !== 'undefined' && location.origin && location.origin !== 'null'
      ? location.origin
      : 'http://localhost'
  try {
    const raw = appConfig.apiBase
    const baseUrl = raw ? new URL(raw, fallback) : new URL(fallback)
    const p = baseUrl.pathname.replace(/\/+$/, '')
    return { baseUrl, prefix: p === '/' ? '' : p }
  } catch {
    return { baseUrl: new URL(fallback), prefix: '' }
  }
}

function hasPathPrefix(value: string, prefix: string): boolean {
  return value === prefix || value.startsWith(`${prefix}/`) || value.startsWith(`${prefix}?`) || value.startsWith(`${prefix}#`)
}

function resolveArchiveUrl(metaRawUrl: string): { url: URL; prefix: string } | null {
  if (!metaRawUrl) return null
  const { baseUrl, prefix } = resolveApiBase()
  const target = prefix && /^\/(?!\/)/.test(metaRawUrl) && !hasPathPrefix(metaRawUrl, prefix) ? prefix + metaRawUrl : metaRawUrl
  try {
    const baseHref = baseUrl.href.endsWith('/') ? baseUrl.href : `${baseUrl.href}/`
    return { url: new URL(target, baseHref), prefix }
  } catch {
    return null
  }
}

function rewriteAdToAp(pathname: string, prefix: string): string {
  if (prefix && pathname.startsWith(`${prefix}/ad/`)) {
    return `${prefix}/ap/${pathname.slice(prefix.length + 4)}`
  }
  if (pathname.startsWith('/ad/')) {
    return `/ap/${pathname.slice(4)}`
  }
  return pathname
}

/**
 * Builds the extraction URL for an inner archive entry from `meta.raw_url` (`/ae`, `/ad`, `/sad`).
 * Preserves existing query parameters (such as share `pwd`), uses `meta.sign` (not regular `Obj.sign`),
 * preserves subpath `apiBase` prefixes on relative URLs, and rewrites `/ad/` → `/ap/` when `mode === 'proxy'`
 * so JS byte reads avoid cross-origin CORS failures.
 */
export function archiveInnerUrl(
  metaRawUrl: string,
  metaSign: string,
  innerPath: string,
  archivePass = '',
  opts?: { mode?: 'direct' | 'proxy'; sharePwd?: string },
): string {
  const resolved = resolveArchiveUrl(metaRawUrl)
  if (!resolved) return ''
  const { url, prefix } = resolved
  if (opts?.mode === 'proxy') url.pathname = rewriteAdToAp(url.pathname, prefix)
  url.searchParams.set('inner', normalizeInnerPath(innerPath))
  if (metaSign) url.searchParams.set('sign', metaSign)
  if (archivePass) url.searchParams.set('pass', archivePass)
  else url.searchParams.delete('pass')
  if (opts?.sharePwd && !url.searchParams.has('pwd')) url.searchParams.set('pwd', opts.sharePwd)
  return url.toString()
}

/** True when `metaRawUrl` uses `/ae` or `/sad`, which stream HTTP 200 without byte-range seeking. */
export function isNoSeekArchiveUrl(metaRawUrl: string): boolean {
  const resolved = resolveArchiveUrl(metaRawUrl)
  if (!resolved) return false
  const { url, prefix } = resolved
  const { pathname } = url
  const rel = prefix && (pathname === prefix || pathname.startsWith(`${prefix}/`)) ? pathname.slice(prefix.length) : pathname
  return rel.startsWith('/ae/') || rel === '/sad' || rel.startsWith('/sad/')
}
