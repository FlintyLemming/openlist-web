import { For, Show } from 'solid-js'
import { appConfig } from '~/config'
import { t, type DictKey } from '~/i18n'
import { formatClock, formatPair, formatSize } from '~/lib/format'
import { etaParts } from '~/lib/speed'
import { canCancel, canDelete, canRetry, phaseOf } from '~/lib/task-state'
import { hrefFor, navigate } from '~/state/router'
import { uploadErrorText, type UploadItem } from '~/state/uploads'
import { narrow } from '~/state/viewport'
import { Button } from '~/ui/Button'
import { ProgressBar } from '~/ui/Feedback'
import { Icon } from '~/ui/Icon'
import { groupBytes, localView, stateView, type Dest, type GroupRow, type LocalRow, type Row, type StateView, type TaskRow } from './rows'
import { allows, type Op } from './taskOps'

export interface SpeedInfo {
  speed: number
  eta: number | null
}

interface InlineAction {
  label: string
  run: () => void
}

function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '—'
  const p = etaParts(seconds)
  return t(`task.eta_${p.key}` as DictKey, { a: p.a, b: p.b })
}

function formatElapsed(start: string | null, end: string | null): string {
  if (!start || !end) return '—'
  const ms = Date.parse(end) - Date.parse(start)
  if (!Number.isFinite(ms) || ms < 0) return '—'
  return formatClock(Math.round(ms / 1000))
}

const formatSpeed = (bps: number): string => (bps > 0 ? `${formatSize(bps)}/s` : '—')

/** The state; on a phone it sits under the name and also carries a failure's error, which has more room there. */
function StateCell(props: { view: StateView; title?: string; note?: string }) {
  return (
    <div class="ft-c" role="gridcell">
      <span class={`st ${props.view.tone}`} title={props.title}>
        <Show when={props.view.icon}>{(ico) => <Icon name={ico()} size={12} />}</Show>
        {t(props.view.label)}
      </span>
      <Show when={props.note}>{(n) => <span class="tt-note" title={n()}>{n()}</span>}</Show>
    </div>
  )
}

function DestCell(props: { dest: Dest; done: boolean }) {
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    e.stopPropagation()
    if (props.dest.path) navigate(props.dest.path)
  }
  return (
    <div class="ft-c m" role="gridcell">
      <Show
        when={props.done && props.dest.path}
        fallback={<span title={props.dest.text}>{props.dest.text || '—'}</span>}
      >
        {(p) => (
          <a class="tt-lk" href={hrefFor(appConfig.basePath, p())} tabindex="-1" title={props.dest.text} onClick={onClick}>
            {props.dest.text}
          </a>
        )}
      </Show>
    </div>
  )
}

function FailedActions(props: { actions: readonly InlineAction[] }) {
  return (
    <div class="ft-c tt-acts" role="gridcell">
      <For each={props.actions}>
        {(a, i) => (
          <Button
            variant={i() === 0 ? 'primary' : 'default'}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              a.run()
            }}
          >
            {a.label}
          </Button>
        )}
      </For>
    </div>
  )
}

export function TaskRowCells(props: {
  row: TaskRow
  speed: SpeedInfo
  admin: boolean
  onOp: (op: Op, row: Row) => void
  onCopyLink: (url: string) => void
}) {
  const tk = () => props.row.task
  const view = () => stateView(props.row.type, tk())
  const st = () => tk().state
  const phase = () => phaseOf(st())
  const isWaiting = () => st() === 0 || st() === 8 || st() === 9
  const pct = () => (st() === 2 ? 100 : Math.min(100, Math.max(0, Math.round(tk().progress))))

  const sizeText = () => {
    const total = tk().total_bytes
    if (!Number.isFinite(total) || total <= 0) return '—'
    if (phase() === 'finished') return formatSize(total)
    if (isWaiting()) return '—'
    return formatPair((tk().progress / 100) * total, total)
  }

  const failedActs = (): InlineAction[] => {
    const acts: InlineAction[] = []
    if (canRetry(st())) acts.push({ label: t('task.retry'), run: () => props.onOp('retry', props.row) })
    if (canCancel(st())) acts.push({ label: t('task.cancel'), run: () => props.onOp('cancel', props.row) })
    if (props.row.url) acts.push({ label: t('task.copy_link'), run: () => props.onCopyLink(props.row.url!) })
    if (canDelete(st())) acts.push({ label: t('task.delete'), run: () => props.onOp('delete', props.row) })
    return acts
  }

  return (
    <>
      <StateCell
        view={view()}
        title={phase() === 'running' ? tk().status || undefined : undefined}
        note={narrow() && phase() === 'failed' ? tk().error : undefined}
      />
      <div class="ft-c" role="gridcell">
        <Show
          when={phase() !== 'failed'}
          fallback={
            <Show when={!narrow()}>
              <span class="tt-err" title={tk().error}>
                {tk().error || t('task.st_failed')}
              </span>
            </Show>
          }
        >
          <Show when={!isWaiting()} fallback={<span class="tt-m">—</span>}>
            <div class="tt-pb">
              <ProgressBar value={pct()} tone={view().bar} label={props.row.name} />
              <span class="p">{pct()}%</span>
            </div>
          </Show>
        </Show>
      </div>
      <Show when={!narrow()}>
        <Show when={phase() !== 'failed'} fallback={<FailedActions actions={failedActs()} />}>
          <div class="ft-c m r" role="gridcell">{formatSpeed(props.speed.speed)}</div>
          <div class="ft-c m r" role="gridcell">
            <Show when={st() === 2} fallback={phase() === 'running' && !isWaiting() ? formatEta(props.speed.eta) : '—'}>
              <span title={t('task.elapsed')}>{formatElapsed(tk().start_time, tk().end_time)}</span>
            </Show>
          </div>
          <div class="ft-c m r" role="gridcell">{sizeText()}</div>
        </Show>
        <DestCell dest={props.row.dest} done={st() === 2} />
        <Show when={props.admin}>
          <div class="ft-c m" role="gridcell">{tk().creator || '—'}</div>
        </Show>
      </Show>
    </>
  )
}

export function GroupRowCells(props: {
  row: GroupRow
  speed: SpeedInfo
  admin: boolean
  onOp: (op: Op, row: Row) => void
}) {
  const view = () => stateView('offline_download_transfer', { state: props.row.state, status: '' })
  const phase = () => phaseOf(props.row.state)
  const bytes = () => groupBytes(props.row.members)
  const pct = () => {
    const b = bytes()
    if (b.total > 0) return Math.min(100, Math.max(0, Math.round((b.sent / b.total) * 100)))
    return Math.round((props.row.done / Math.max(1, props.row.total)) * 100)
  }
  const sizeText = () => {
    const b = bytes()
    if (b.total <= 0) return '—'
    if (props.row.state === 2 || props.row.state === 4) return formatSize(b.total)
    return formatPair(b.sent, b.total)
  }
  const failedActs = (): InlineAction[] => {
    const p = { tasks: props.row.members, local: [] }
    const acts: InlineAction[] = []
    if (allows('retry', p)) acts.push({ label: t('task.retry'), run: () => props.onOp('retry', props.row) })
    if (allows('cancel', p)) acts.push({ label: t('task.cancel'), run: () => props.onOp('cancel', props.row) })
    if (allows('delete', p)) acts.push({ label: t('task.delete'), run: () => props.onOp('delete', props.row) })
    return acts
  }

  return (
    <>
      <StateCell view={view()} />
      <div class="ft-c" role="gridcell">
        <Show when={props.row.state !== 0} fallback={<span class="tt-m">—</span>}>
          <div class="tt-pb">
            <ProgressBar value={pct()} tone={view().bar} label={props.row.name} />
            <span class="p">
              {props.row.done}/{props.row.total}
            </span>
          </div>
        </Show>
      </div>
      <Show when={!narrow()}>
        <Show when={phase() !== 'failed'} fallback={<FailedActions actions={failedActs()} />}>
          <div class="ft-c m r" role="gridcell">{formatSpeed(props.speed.speed)}</div>
          <div class="ft-c m r" role="gridcell">{props.row.state === 1 ? formatEta(props.speed.eta) : '—'}</div>
          <div class="ft-c m r" role="gridcell">{sizeText()}</div>
        </Show>
        <DestCell dest={props.row.dest} done={props.row.state === 2} />
        <Show when={props.admin}>
          <div class="ft-c m" role="gridcell">{props.row.members[0]?.task.creator || '—'}</div>
        </Show>
      </Show>
    </>
  )
}

export function LocalRowCells(props: {
  row: LocalRow
  getItem: (id: string) => UploadItem | undefined
  admin: boolean
  onOp: (op: Op, row: Row) => void
}) {
  const item = () => props.getItem(props.row.id)
  const view = () => localView(item()?.status ?? 'pending')
  const pct = () => {
    const it = item()
    if (!it) return 0
    if (it.status === 'done' || it.status === 'backending') return 100
    return Math.min(100, Math.max(0, Math.round(it.progress)))
  }
  const eta = () => {
    const it = item()
    if (!it || it.status !== 'uploading' || it.speed <= 0 || it.size <= 0) return null
    return Math.max(0, (it.size * (1 - it.progress / 100)) / it.speed)
  }
  const sizeText = () => {
    const it = item()
    if (!it || it.size <= 0) return '—'
    if (it.status === 'done' || it.status === 'canceled') return formatSize(it.size)
    return formatPair((it.progress / 100) * it.size, it.size)
  }
  const dest = (): Dest => {
    const d = item()?.dir ?? ''
    return { text: d === '/' ? '/' : d.replace(/^\/+/, ''), path: d || null }
  }
  const failedActs = (): InlineAction[] => [
    { label: t('task.retry'), run: () => props.onOp('retry', props.row) },
    { label: t('task.remove'), run: () => props.onOp('delete', props.row) },
  ]

  return (
    <Show when={item()}>
      {(it) => (
        <>
          <StateCell view={view()} note={narrow() && it().status === 'error' ? uploadErrorText(it()) : undefined} />
          <div class="ft-c" role="gridcell">
            <Show
              when={it().status !== 'error'}
              fallback={
                <Show when={!narrow()}>
                  <span class="tt-err" title={uploadErrorText(it())}>
                    {uploadErrorText(it()) || t('task.st_failed')}
                  </span>
                </Show>
              }
            >
              <Show when={it().status !== 'pending'} fallback={<span class="tt-m">—</span>}>
                <div class="tt-pb">
                  <ProgressBar value={pct()} tone={view().bar} label={it().name} />
                  <span class="p">{pct()}%</span>
                </div>
              </Show>
            </Show>
          </div>
          <Show when={!narrow()}>
            <Show when={it().status !== 'error'} fallback={<FailedActions actions={failedActs()} />}>
              <div class="ft-c m r" role="gridcell">{it().status === 'uploading' ? formatSpeed(it().speed) : '—'}</div>
              <div class="ft-c m r" role="gridcell">{formatEta(eta())}</div>
              <div class="ft-c m r" role="gridcell">{sizeText()}</div>
            </Show>
            <DestCell dest={dest()} done={it().status === 'done'} />
            <Show when={props.admin}>
              <div class="ft-c m" role="gridcell">—</div>
            </Show>
          </Show>
        </>
      )}
    </Show>
  )
}
