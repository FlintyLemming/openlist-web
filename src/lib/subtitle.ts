import type { Obj } from '~/api/types'
import { extname } from './path'

const SUBTITLE_EXTS = new Set(['srt', 'vtt', 'ass', 'ssa'])

const pad = (n: string | number, width: number) => String(n).padStart(width, '0')

/** `1:02:03,5` / `0:00:01.00` -> `01:02:03.500` / `00:00:01.000`; the fraction is a decimal fraction of a second. */
function stamp(h: string, m: string, s: string, frac = ''): string {
  return `${pad(h, 2)}:${m}:${s}.${frac.padEnd(3, '0').slice(0, 3)}`
}
const millis = (v: string) => {
  const [h, m, s, ms] = v.split(/[:.]/).map(Number)
  return ((h! * 60 + m!) * 60 + s!) * 1000 + ms!
}

const lines = (text: string) => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
const vtt = (cues: string[]) => 'WEBVTT\n' + cues.map((c) => `\n${c}\n`).join('')

const SRT_TIME = /(\d+):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d+):(\d{2}):(\d{2})[,.](\d{1,3})/

/** One line of SRT text as WebVTT cue text: \`<i> <b> <u>\` stay, other tags go, a stray \`<\`, \`&\` or \`-->\` is escaped. */
function srtText(line: string): string {
  return line
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/<\/?(?![ibu]>)[a-z][^>]*>/gi, '')
    .replace(/&(?!(?:amp|lt|gt|nbsp|lrm|rlm|#\d+|#x[0-9a-f]+);)/gi, '&amp;')
    .replace(/<(?!\/?[ibu]>)/gi, '&lt;')
    .replace(/-->/g, '--&gt;')
}

/**
 * SubRip to WebVTT: the cue numbers go, \`,\` in the times becomes \`.\`, positions and \`{\an8}\`-style tags are dropped.
 * Line by line: a timing line starts a cue (the number line just above it is the cue's number, not text), and an empty
 * or whitespace-only line ends it, so a missing or blank-looking separator cannot merge two cues.
 */
export function srtToVtt(srt: string): string {
  const cues: { time: string; body: string[] }[] = []
  let cur: (typeof cues)[number] | null = null
  for (const row of lines(srt).split('\n')) {
    const m = SRT_TIME.exec(row)
    if (m) {
      if (cur && /^\s*\d+\s*$/.test(cur.body[cur.body.length - 1] ?? '')) cur.body.pop()
      cur = { time: stamp(m[1]!, m[2]!, m[3]!, m[4]) + ' --> ' + stamp(m[5]!, m[6]!, m[7]!, m[8]), body: [] }
      cues.push(cur)
    } else if (!row.trim()) cur = null
    else cur?.body.push(row)
  }
  return vtt(
    cues.flatMap((c) => {
      const body = c.body.map(srtText).filter((l) => l.trim())
      return body.length ? [c.time + '\n' + body.join('\n')] : []
    }),
  )
}

const ASS_TIME = /^\s*(\d+):(\d{2}):(\d{2})[.:](\d+)\s*$/

/** Advanced SubStation Alpha to WebVTT: only the Dialogue text stays (override tags removed, `\N` a line break). */
export function assToVtt(ass: string): string {
  const cues: { start: number; text: string }[] = []
  let cols: string[] = []
  let inEvents = false
  for (const row of lines(ass).split('\n')) {
    const section = /^\s*\[(.+)\]\s*$/.exec(row)
    if (section) {
      inEvents = section[1]!.toLowerCase() === 'events'
      continue
    }
    if (!inEvents) continue
    const f = /^\s*Format:\s*(.*)$/i.exec(row)
    if (f) {
      cols = f[1]!.split(',').map((c) => c.trim().toLowerCase())
      continue
    }
    const d = /^\s*Dialogue:\s?(.*)$/i.exec(row)
    if (!d) continue
    const iStart = cols.includes('start') ? cols.indexOf('start') : 1
    const iEnd = cols.includes('end') ? cols.indexOf('end') : 2
    const iText = cols.includes('text') ? cols.indexOf('text') : 9
    const parts = d[1]!.split(',')
    const raw = parts.slice(iText).join(',') // the text is the last column and may hold commas
    const a = ASS_TIME.exec(parts[iStart] ?? '')
    const b = ASS_TIME.exec(parts[iEnd] ?? '')
    if (!a || !b || /\{[^}]*\\p[1-9]/.test(raw)) continue // a drawing, not text
    const text = raw
      .replace(/\{[^}]*\}/g, '')
      .replace(/\\[Nn]/g, '\n')
      .replace(/\\h/g, '\u00a0')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean) // an empty line would end the cue
      .map((l) => l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'))
      .join('\n')
    if (!text) continue
    const start = stamp(a[1]!, a[2]!, a[3]!, a[4])
    cues.push({ start: millis(start), text: `${start} --> ${stamp(b[1]!, b[2]!, b[3]!, b[4])}\n${text}` })
  }
  // Stable sort: players want the cues in time order, scripts do not always keep it.
  return vtt(cues.sort((x, y) => x.start - y.start).map((c) => c.text))
}

/** A subtitle file's text as WebVTT, by its extension. */
export function toVtt(name: string, text: string): string {
  const ext = extname(name)
  if (ext === 'srt') return srtToVtt(text)
  if (ext === 'ass' || ext === 'ssa') return assToVtt(text)
  return text.replace(/^\uFEFF/, '')
}

/** Simplified Chinese as a whole word, alone or combined with Japanese (JPSC, SCJP, JPNCHS); not `cht`, `jptc` or `desc`. */
const SIMPLIFIED = /^(?:jp|jpn)?(?:chs|sc|zh)(?:jp|jpn)?$/i

const stemOf = (videoName: string) => {
  const dot = videoName.lastIndexOf('.')
  return (dot > 0 ? videoName.slice(0, dot) : videoName).toLowerCase()
}

/**
 * Subtitle files next to a video: its name without the extension, then anything but a letter, combining mark or
 * digit (a dot, space, bracket, fullwidth mark), starts theirs. A mark continues the word (कम → कमी, NFD é).
 */
export function subtitleCandidates(videoName: string, related: readonly Obj[]): Obj[] {
  const stem = stemOf(videoName)
  return related.filter((o) => {
    const n = o.name.toLowerCase()
    return !o.is_dir && SUBTITLE_EXTS.has(extname(o.name)) && n.startsWith(stem) && /^[^\p{L}\p{M}\p{N}]/u.test(n.slice(stem.length))
  })
}

/** The one to show first: Chinese by a word of its name after the video's (\`.chs.\`, \`_sc\`, \`-zh\`, \`.简体.\`), else the first. */
export function defaultSubtitle(c: readonly Obj[], videoName: string): Obj | null {
  const stem = stemOf(videoName)
  const chinese = (o: Obj) => {
    const n = o.name.toLowerCase()
    const tail = (n.startsWith(stem) ? n.slice(stem.length) : n).replace(/\.[^.]*$/, '')
    return tail.split(/[^\p{L}\p{M}\p{N}]+/u).some((w) => SIMPLIFIED.test(w) || w.includes('简'))
  }
  return c.find(chinese) ?? c[0] ?? null
}
