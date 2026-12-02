import { t, type DictKey } from '~/i18n'
import { formatPair, formatSize } from '~/lib/format'
import { etaParts } from '~/lib/speed'
import { phaseOf } from '~/lib/task-state'
import { copyLines } from '~/pages/files/fileOps'
import { uploadErrorText, type UploadItem } from '~/state/uploads'
import type { MenuItem } from '~/ui/Menu'
import type { SpeedInfo } from './TaskCells'
import { groupBytes, type Row } from './rows'
import { buildTaskMenu, pickedRow } from './taskOps'

const noop = () => {}

type InfoMenuItem = Extract<MenuItem, { id: string }> & { info: boolean }

function infoItem(id: string, label: string): MenuItem {
  const item: InfoMenuItem = { id, label, disabled: true, info: true, onSelect: noop }
  return item
}

function fmtEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return ''
  const p = etaParts(seconds)
  return t(`task.eta_${p.key}` as DictKey, { a: p.a, b: p.b })
}

const kv = (k: DictKey, v: string) => t('common.kv', { k: t(k), v })

function errorOf(row: Row, local?: UploadItem): string {
  if (row.kind === 'task') return row.task.error
  if (row.kind === 'local') return local ? uploadErrorText(local) : ''
  return [...new Set(row.members.map((m) => m.task.error).filter(Boolean))].join('\n')
}

function detailsFor(row: Row, speed: SpeedInfo, local?: UploadItem): string[] {
  const lines: string[] = []
  if (row.kind === 'task') {
    const tk = row.task
    const phase = phaseOf(tk.state)
    const waiting = tk.state === 0 || tk.state === 8 || tk.state === 9
    if (row.name) lines.push(row.name)
    if (speed.speed > 0) lines.push(kv('transfer.col_speed', `${formatSize(speed.speed)}/s`))
    if (phase === 'running' && !waiting) {
      const e = fmtEta(speed.eta)
      if (e) lines.push(kv('transfer.col_eta', e))
    }
    if (Number.isFinite(tk.total_bytes) && tk.total_bytes > 0) {
      const sz = phase === 'finished' || phase === 'failed' || waiting ? formatSize(tk.total_bytes) : formatPair((tk.progress / 100) * tk.total_bytes, tk.total_bytes)
      lines.push(kv('transfer.col_size', sz))
    }
    if (row.dest.text) lines.push(kv('transfer.col_dest', row.dest.text))
    if (tk.error) lines.push(tk.error)
  } else if (row.kind === 'group') {
    if (row.name) lines.push(`${row.name} ${t('task.group_files', { n: row.total })}`)
    if (speed.speed > 0) lines.push(kv('transfer.col_speed', `${formatSize(speed.speed)}/s`))
    if (row.state === 1) {
      const e = fmtEta(speed.eta)
      if (e) lines.push(kv('transfer.col_eta', e))
    }
    const b = groupBytes(row.members)
    if (b.total > 0) {
      const sz = row.state === 2 || row.state === 4 ? formatSize(b.total) : formatPair(b.sent, b.total)
      lines.push(kv('transfer.col_size', sz))
    }
    if (row.dest.text) lines.push(kv('transfer.col_dest', row.dest.text))
    const err = errorOf(row)
    if (err) lines.push(err)
  } else if (local) {
    if (local.name) lines.push(local.name)
    if (local.status === 'uploading' && local.speed > 0) lines.push(kv('transfer.col_speed', `${formatSize(local.speed)}/s`))
    if (local.status === 'uploading' && local.speed > 0 && local.size > 0) {
      const e = fmtEta(Math.max(0, (local.size * (1 - local.progress / 100)) / local.speed))
      if (e) lines.push(kv('transfer.col_eta', e))
    }
    if (local.size > 0) {
      const sz = local.status === 'done' || local.status === 'canceled' ? formatSize(local.size) : formatPair((local.progress / 100) * local.size, local.size)
      lines.push(kv('transfer.col_size', sz))
    }
    const d = local.dir === '/' ? '/' : local.dir.replace(/^\/+/, '')
    if (d) lines.push(kv('transfer.col_dest', d))
    const err = uploadErrorText(local)
    if (err) lines.push(err)
  }
  return lines
}

export interface TaskSheetOpts {
  expanded?: boolean
  onToggleGroup?: (key: string) => void
}

/** Builds the phone touch-tap bottom sheet for a task row: readable details, then actions. */
export function buildTaskSheet(row: Row, speed: SpeedInfo, local?: UploadItem, opts?: TaskSheetOpts): MenuItem[] {
  const info: MenuItem[] = detailsFor(row, speed, local).map((label, i) => infoItem(`info-${i}`, label))
  const destPath = row.kind === 'local' ? (local?.dir ?? null) : row.dest.path
  const acts: MenuItem[] = []
  if (row.kind === 'group' && opts?.onToggleGroup) {
    acts.push({
      id: 'toggleGroup',
      label: opts.expanded ? t('task.collapse_group') : t('task.expand_group_only'),
      icon: opts.expanded ? 'chevron-up' : 'chevron-down',
      onSelect: () => opts.onToggleGroup!(row.key),
    })
  }
  acts.push(...buildTaskMenu(pickedRow(row), destPath))
  const err = errorOf(row, local)
  if (err) {
    acts.push({
      id: 'copyError',
      label: t('task.copy_error'),
      icon: 'copy',
      onSelect: () => void copyLines([err]),
    })
  }
  if (info.length && acts.length) return [...info, { separator: true }, ...acts]
  return [...info, ...acts]
}
