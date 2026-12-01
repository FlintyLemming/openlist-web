import { bdecode, BencodeError, rawValue, type BValue } from './bencode'
import { sha1, toHex } from './sha1'

export type LinkKind = 'magnet' | 'http' | 'ed2k' | 'other'

export const ED2K_TOOLS: readonly string[] = ['115 Cloud', '115 Open', 'Thunder', 'ThunderX', 'ThunderBrowser']

const dec = new TextDecoder()

export function splitLinks(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export function linkKind(url: string): LinkKind {
  if (/^magnet:/i.test(url)) return 'magnet'
  if (/^https?:\/\//i.test(url)) return 'http'
  if (/^ed2k:\/\//i.test(url)) return 'ed2k'
  return 'other'
}

export function countKinds(urls: readonly string[]): Record<LinkKind, number> {
  const out: Record<LinkKind, number> = { magnet: 0, http: 0, ed2k: 0, other: 0 }
  for (const u of urls) out[linkKind(u)]++
  return out
}

/** Matches OpenList v4.2.10 internal/offline_download/tool/add.go AddURL routing rules. */
export function supportedBy(tool: string, url: string, tools: readonly string[]): boolean {
  const k = linkKind(url)
  if (k === 'ed2k') return tools.some((t) => ED2K_TOOLS.includes(t))
  if (tool === 'SimpleHttp') return k === 'http'
  return true
}

const isDict = (v: BValue | undefined): v is { [key: string]: BValue } =>
  v !== null && typeof v === 'object' && !(v instanceof Uint8Array) && !Array.isArray(v)

const asString = (v: BValue | undefined): string => (v instanceof Uint8Array ? dec.decode(v) : '')

export async function torrentToMagnet(bytes: Uint8Array): Promise<string> {
  const root = bdecode(bytes)
  if (!isDict(root)) throw new BencodeError('torrent root is not a dictionary')
  const info = root.info
  if (!isDict(info)) throw new BencodeError('torrent info is not a dictionary')
  const infoRaw = rawValue(bytes, 'info')
  if (!infoRaw) throw new BencodeError('missing info dictionary')

  const parts = [`xt=urn:btih:${toHex(await sha1(infoRaw))}`]
  const name = asString(info.name)
  if (name) parts.push(`dn=${encodeURIComponent(name)}`)

  if (typeof info.length === 'number' && info.length >= 0) {
    parts.push(`xl=${info.length}`)
  } else if (Array.isArray(info.files) && info.files.length > 0) {
    let total = 0
    for (const f of info.files) {
      if (isDict(f) && typeof f.length === 'number' && f.length >= 0) total += f.length
    }
    parts.push(`xl=${total}`)
  }

  const seen = new Set<string>()
  const addTr = (v: BValue | undefined) => {
    const s = asString(v)
    if (!s || seen.has(s)) return
    seen.add(s)
    parts.push(`tr=${encodeURIComponent(s)}`)
  }
  addTr(root.announce)
  if (Array.isArray(root['announce-list'])) {
    for (const tier of root['announce-list']) {
      if (Array.isArray(tier)) for (const tr of tier) addTr(tr)
    }
  }
  return `magnet:?${parts.join('&')}`
}
