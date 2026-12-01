import { t, type DictKey } from '~/i18n'
import { formatPair, formatSize } from '~/lib/format'
import { etaParts } from '~/lib/speed'
import { phaseOf } from '~/lib/task-state'
import type { UploadItem } from '~/state/uploads'
import type { MenuItem } from '~/ui/Menu'
import type { SpeedInfo } from './TaskCells'
import { groupBytes, type Row } from './rows'
import { buildTaskMenu, pickedRow } from './taskOps'

const noop = () => {}

function fmtEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return ''
  const p = etaParts(seconds)
  return t(`task.eta_${p.key}` as DictKey, { a: p.a, b: p.b })
}

function detailsFor(row: Row, speed: SpeedInfo, local?: UploadItem): string[] {
  const lines: string[] = []
  if (row.kind === 'task') {
    const tk = row.task
    const phase = phaseOf(tk.state)
    const waiting = tk.state === 0 || tk.state === 8 || tk.state === 9
    if (speed.speed > 0) lines.push(`${t('transfer.col_speed')}：${formatSize(speed.speed)}/s`)
    if (phase === 'running' && !waiting) {
      const e = fmtEta(speed.eta)
      if (e) lines.push(`${t('transfer.col_eta')}：${e}`)
    }
    if (Number.isFinite(tk.total_bytes) && tk.total_bytes > 0) {
      const sz = phase === 'finished' || phase === 'failed' || waiting ? formatSize(tk.total_bytes) : formatPair((tk.progress / 100) * tk.total_bytes, tk.total_bytes)
      lines.push(`${t('transfer.col_size')}：${sz}`)
    }
    if (row.dest.text) lines.push(`${t('transfer.col_dest')}：${row.dest.text}`)
    if (tk.error) lines.push(tk.error)
  } else if (row.kind === 'group') {
    if (speed.speed > 0) lines.push(`${t('transfer.col_speed')}：${formatSize(speed.speed)}/s`)
    if (row.state === 1) {
      const e = fmtEta(speed.eta)
      if (e) lines.push(`${t('transfer.col_eta')}：${e}`)
    }
    const b = groupBytes(row.members)
    if (b.total > 0) {
      const sz = row.state === 2 || row.state === 4 ? formatSize(b.total) : formatPair(b.sent, b.total)
      lines.push(`${t('transfer.col_size')}：${sz}`)
    }
    if (row.dest.text) lines.push(`${t('transfer.col_dest')}：${row.dest.text}`)
  } else if (local) {
    if (local.status === 'uploading' && local.speed > 0) lines.push(`${t('transfer.col_speed')}：${formatSize(local.speed)}/s`)
    if (local.status === 'uploading' && local.speed > 0 && local.size > 0) {
      const e = fmtEta(Math.max(0, (local.size * (1 - local.progress / 100)) / local.speed))
      if (e) lines.push(`${t('transfer.col_eta')}：${e}`)
    }
    if (local.size > 0) {
      const sz = local.status === 'done' || local.status === 'canceled' ? formatSize(local.size) : formatPair((local.progress / 100) * local.size, local.size)
      lines.push(`${t('transfer.col_size')}：${sz}`)
    }
    const d = local.dir === '/' ? '/' : local.dir.replace(/^\/+/, '')
    if (d) lines.push(`${t('transfer.col_dest')}：${d}`)
    if (local.error) lines.push(local.error)
  }
  return lines
}

/** Builds the phone touch-tap bottom sheet for a task row: non-clickable details, then actions. */
export function buildTaskSheet(row: Row, speed: SpeedInfo, local?: UploadItem): MenuItem[] {
  const info: MenuItem[] = detailsFor(row, speed, local).map((label, i) => ({
    id: `info-${i}`,
    label,
    disabled: true,
    onSelect: noop,
  }))
  const destPath = row.kind === 'local' ? (local?.dir ?? null) : row.dest.path
  const acts = buildTaskMenu(pickedRow(row), destPath)
  if (info.length && acts.length) return [...info, { separator: true }, ...acts]
  return [...info, ...acts]
}
