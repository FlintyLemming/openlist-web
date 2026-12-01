const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']

export function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  let i = 0
  let v = bytes
  while (v >= 1024 && i < UNITS.length - 1) {
    v /= 1024
    i++
  }
  const shown = (n: number, u: number) => (u === 0 ? String(Math.round(n)) : u >= 3 ? n.toFixed(2) : n.toFixed(1).replace(/\.0$/, ''))
  // A value that rounds up to 1024 says so in the next unit: 1048575 B is "1 MB", not "1024 KB".
  if (Number(shown(v, i)) >= 1024 && i < UNITS.length - 1) {
    v /= 1024
    i++
  }
  return `${shown(v, i)} ${UNITS[i]}`
}

const pad = (n: number) => String(n).padStart(2, '0')

/** `YYYY-MM-DD HH:mm` in local time; '' for invalid dates and the zero date. */
export function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime()) || d.getFullYear() <= 1) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = pad(s % 60)
  return h > 0 ? `${h}:${pad(m)}:${sec}` : `${m}:${sec}`
}
