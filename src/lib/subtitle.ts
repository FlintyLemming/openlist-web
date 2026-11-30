import type { Obj } from '~/api/types'
import { extname } from './path'

const SUBTITLE_EXTS = new Set(['srt', 'vtt', 'ass', 'ssa'])
const CHINESE = /(chs|sc|zh|简)/i

const pad = (n: string | number, width: number) => String(n).padStart(width, '0')

/** `1:02:03,5` / `0:00:01.00` -> `01:02:03.500` / `00:00:01.000`; the fraction is a decimal fraction of a second. */
function stamp(h: string, m: string, s: string, frac = ''): string {
  return `${pad(h, 2)}:${m}:${s}.${frac.padEnd(3, '0').slice(0, 3)}`
}
const millis = (v: string) => {
  const [h, m, s, ms] = v.split(/[:.]/).map(Number)
  return ((h! * 60 + m!) * 60 + s!) * 1000 + ms!
}

const lines = (text: string) => text.replace(/^﻿/, '').replace(/\r\n?/g, '\n')
const vtt = (cues: string[]) => 'WEBVTT\n' + cues.map((c) => `\n${c}\n`).join('')

const SRT_TIME = /(\d+):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d+):(\d{2}):(\d{2})[,.](\d{1,3})/

/** SubRip to WebVTT: the cue numbers go, `,` in the times becomes `.`, positions and `{\an8}`-style tags are dropped. */
export function srtToVtt(srt: string): string {
  const cues: string[] = []
  for (const block of lines(srt).split(/\n{2,}/)) {
    const rows = block.split('\n')
    const at = rows.findIndex((r) => SRT_TIME.test(r))
    if (at < 0) continue
    const m = SRT_TIME.exec(rows[at]!)!
    const body = rows.slice(at + 1).map((r) => r.replace(/\{\\[^}]*\}/g, '')).join('\n').trim()
    if (!body) continue
    cues.push(`${stamp(m[1]!, m[2]!, m[3]!, m[4])} --> ${stamp(m[5]!, m[6]!, m[7]!, m[8])}\n${body}`)
  }
  return vtt(cues)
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
      .replace(/\\h/g, ' ')
      .split('\n')
      .map((s) => s.trim())
      .join('\n')
      .trim()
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
  return text.replace(/^﻿/, '')
}

/** Subtitle files next to a video: its name without the extension is the start of theirs. */
export function subtitleCandidates(videoName: string, related: readonly Obj[]): Obj[] {
  const dot = videoName.lastIndexOf('.')
  const stem = (dot > 0 ? videoName.slice(0, dot) : videoName).toLowerCase()
  return related.filter((o) => !o.is_dir && SUBTITLE_EXTS.has(extname(o.name)) && o.name.toLowerCase().startsWith(stem))
}

/** The one to show first: Chinese by its file name, else the first. */
export function defaultSubtitle(c: readonly Obj[]): Obj | null {
  return c.find((o) => CHINESE.test(o.name)) ?? c[0] ?? null
}
