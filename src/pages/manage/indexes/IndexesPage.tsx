import { batch, createEffect, createSignal, createUniqueId, on, onCleanup, Show } from 'solid-js'
import type { Resp } from '~/api/http'
import { indexBuild, indexClear, indexProgress, indexStop, indexUpdate, type IndexProgress } from '~/api/index'
import { formatDate } from '~/lib/format'
import { startPolling } from '~/state/poll'
import { account, me } from '~/state/session'
import { pollAllowed } from '~/state/tasks'
import { Button } from '~/ui/Button'
import { confirmDialog } from '~/ui/Dialog'
import { InfoBar, Spinner, StatusDot } from '~/ui/Feedback'
import { TextInput } from '~/ui/Field'
import { toast } from '~/ui/Toast'
import { tm, type ManageKey } from '../i18n'
import { pickServerFolder } from '../path'
import { SettingForm } from '../settings/SettingForm'

type Status = 'loading' | 'unavailable' | 'ready' | 'error'
type Busy = 'build' | 'update' | 'stop' | 'clear' | null

const parsePaths = (raw: string): string[] =>
  raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)

export default function IndexesPage() {
  const pathsId = createUniqueId()
  const depthId = createUniqueId()

  const [progress, setProgress] = createSignal<IndexProgress | null>(null)
  const [status, setStatus] = createSignal<Status>('loading')
  const [loadErr, setLoadErr] = createSignal('')
  const [busy, setBusy] = createSignal<Busy>(null)
  const [polling, setPolling] = createSignal(false)
  const [pathsText, setPathsText] = createSignal('')
  const [maxDepthText, setMaxDepthText] = createSignal('-1')
  const [updateErr, setUpdateErr] = createSignal('')

  let disposed = false
  let seq = 0
  let inflight: AbortController | null = null
  let stopPoll: (() => void) | null = null

  function stopPolling(): void {
    if (stopPoll) {
      const fn = stopPoll
      stopPoll = null
      fn()
    }
    setPolling(false)
  }

  function markUnavailable(): void {
    stopPolling()
    batch(() => { setProgress(null); setLoadErr(''); setStatus('unavailable') })
  }

  function startPoll(skipImmediate = false): void {
    if (stopPoll || disposed) return
    let skip = skipImmediate
    let active = true
    setPolling(true)
    const cancel = startPolling(
      async () => {
        if (!active || disposed) return
        if (skip) { skip = false; return }
        await loadProgress()
      },
      2000,
      { allowed: pollAllowed },
    )
    stopPoll = () => { active = false; cancel() }
    skip = false
    if (disposed) stopPolling()
  }

  async function loadProgress(): Promise<void> {
    if (disposed) return
    inflight?.abort()
    const ac = new AbortController()
    inflight = ac
    const mine = ++seq
    const who = account()
    const r = await indexProgress(ac.signal)
    if (inflight === ac) inflight = null
    if (disposed || mine !== seq || account() !== who || ac.signal.aborted || r.code === -1) return
    if (r.code === 404) return markUnavailable()
    if (r.code === 200) {
      const data: IndexProgress = r.data ?? { obj_count: 0, is_done: true, last_done_time: null, error: '' }
      batch(() => { setProgress(data); setLoadErr(''); setStatus('ready') })
      if (data.is_done) stopPolling()
      else startPoll(true)
      return
    }
    batch(() => {
      setLoadErr(r.message || tm('mg.load_failed'))
      if (!progress()) setStatus('error')
    })
  }

  createEffect(
    on(account, () => {
      stopPolling()
      inflight?.abort()
      inflight = null
      batch(() => { setStatus('loading'); setProgress(null); setLoadErr('') })
      void loadProgress()
    }),
  )

  onCleanup(() => {
    disposed = true
    stopPolling()
    inflight?.abort()
    inflight = null
  })

  const building = () => status() === 'ready' && (polling() || (progress() !== null && !progress()!.is_done))
  const canRun = () => status() === 'ready' && !building() && busy() === null
  const lastDoneText = () => {
    const raw = progress()?.last_done_time
    return (raw && formatDate(raw)) || tm('indexes.never')
  }

  async function runAction(
    kind: Exclude<Busy, null>,
    call: () => Promise<Resp<null>>,
    okKey: ManageKey,
    after: () => void,
  ): Promise<void> {
    const who = account()
    setBusy(kind)
    try {
      const r = await call()
      if (disposed || account() !== who) return
      if (r.code === 404) return markUnavailable()
      if (r.code === 200) {
        toast.success(tm(okKey))
        after()
      } else if (r.code !== -1) {
        toast.error(r.message || tm('mg.load_failed'))
      }
    } finally {
      if (!disposed && account() === who) setBusy(null)
    }
  }

  async function onClear(): Promise<void> {
    if (!canRun()) return
    const ok = await confirmDialog({
      title: tm('indexes.clear_title'),
      message: tm('indexes.clear_msg'),
      okText: tm('indexes.clear'),
      danger: true,
    })
    if (!ok || disposed || !canRun()) return
    await runAction('clear', indexClear, 'indexes.cleared', () => void loadProgress())
  }

  async function onPickFolder(): Promise<void> {
    if (!canRun()) return
    const who = account()
    const existing = parsePaths(pathsText())
    const base = me()?.base_path || '/'
    const picked = await pickServerFolder({
      title: tm('indexes.pick_folder'),
      initial: existing.length ? existing[existing.length - 1]! : base,
      base,
    })
    if (!picked || disposed || account() !== who) return
    if (!existing.includes(picked)) {
      setPathsText(existing.length ? `${existing.join('\n')}\n${picked}` : picked)
    }
    setUpdateErr('')
  }

  async function onUpdate(e: Event): Promise<void> {
    e.preventDefault()
    if (!canRun()) return
    const paths = parsePaths(pathsText())
    if (!paths.length) { setUpdateErr(tm('indexes.paths_required')); return }
    const raw = maxDepthText().trim()
    const maxDepth = raw === '' ? -1 : Number(raw)
    if (!Number.isInteger(maxDepth) || maxDepth < -1) { setUpdateErr(tm('indexes.depth_invalid')); return }
    setUpdateErr('')
    await runAction('update', () => indexUpdate(paths, maxDepth), 'indexes.update_started', () => startPoll(false))
  }

  return (
    <>
      <div class="mg-head">
        <h1 class="mg-title">{tm('manage.indexes')}</h1>
      </div>

      <SettingForm group={6} onSaved={() => void loadProgress()} />

      <div class="mg-idx-sec">
        <div class="mg-card">
          <div class="mg-card-head">
            <h2 class="mg-card-title">{tm('indexes.status_card')}</h2>
            <Button icon="refresh" disabled={busy() !== null} onClick={() => void loadProgress()}>{tm('mg.refresh')}</Button>
          </div>
          <Show when={status() === 'loading'}><div class="mg-u-spin"><Spinner /></div></Show>
          <Show when={status() === 'unavailable'}>
            <div class="mg-alert-box"><InfoBar>{tm('indexes.not_enabled')}</InfoBar></div>
          </Show>
          <Show when={loadErr()}>
            {(msg) => <div class="mg-alert-box mg-alert-danger"><InfoBar>{msg()}</InfoBar></div>}
          </Show>
          <Show when={status() === 'ready' && progress()}>
            {(p) => (
              <>
                <dl class="mg-idx-stats">
                  <div class="mg-idx-stat">
                    <dt>{tm('indexes.state')}</dt>
                    <dd>
                      <span class="mg-st" classList={{ ok: !building() }}>
                        <StatusDot on={!building()} hollow={building()} />
                        {building() ? tm('indexes.state_building') : tm('indexes.state_done')}
                      </span>
                    </dd>
                  </div>
                  <div class="mg-idx-stat">
                    <dt>{tm('indexes.obj_count')}</dt>
                    <dd class="mg-num">{p().obj_count}</dd>
                  </div>
                  <div class="mg-idx-stat">
                    <dt>{tm('indexes.last_done')}</dt>
                    <dd class="mg-num">{lastDoneText()}</dd>
                  </div>
                </dl>
                <Show when={p().error}>
                  {(err) => <div class="mg-idx-err"><strong>{tm('indexes.error')}: </strong><span>{err()}</span></div>}
                </Show>
              </>
            )}
          </Show>
          <div class="mg-acts">
            <Button variant="primary" disabled={!canRun()} onClick={() => canRun() && void runAction('build', indexBuild, 'indexes.build_started', () => startPoll(false))}>
              {tm('indexes.build')}
            </Button>
            <Button disabled={!building() || busy() !== null} onClick={() => building() && !busy() && void runAction('stop', indexStop, 'indexes.stopped', () => void loadProgress())}>
              {tm('indexes.stop')}
            </Button>
            <Button variant="danger" disabled={!canRun()} onClick={() => void onClear()}>
              {tm('indexes.clear')}
            </Button>
          </div>
        </div>

        <form class="mg-card" onSubmit={(e) => void onUpdate(e)} novalidate>
          <h2 class="mg-card-title">{tm('indexes.update_card')}</h2>
          <div class="mg-fields">
            <div class="mg-field">
              <div class="mg-idx-head-row">
                <label class="mg-field-lbl" for={pathsId}>{tm('indexes.paths')}</label>
                <Button disabled={!canRun()} onClick={() => void onPickFolder()}>{tm('indexes.pick_folder')}</Button>
              </div>
              <textarea
                id={pathsId}
                class="mg-textarea mg-idx-ta"
                disabled={!canRun()}
                value={pathsText()}
                onInput={(e) => { setPathsText(e.currentTarget.value); setUpdateErr('') }}
              />
              <span class="mg-field-help">{tm('indexes.paths_hint')}</span>
            </div>
            <div class="mg-field">
              <label class="mg-field-lbl" for={depthId}>{tm('indexes.max_depth')}</label>
              <TextInput
                id={depthId}
                type="number"
                class="mg-idx-depth"
                disabled={!canRun()}
                value={maxDepthText()}
                onInput={(v) => { setMaxDepthText(v); setUpdateErr('') }}
              />
              <span class="mg-field-help">{tm('indexes.max_depth_hint')}</span>
            </div>
            <Show when={updateErr()}>{(msg) => <span class="mg-field-err">{msg()}</span>}</Show>
          </div>
          <div class="mg-acts">
            <Button type="submit" variant="primary" disabled={!canRun()}>{tm('indexes.update_btn')}</Button>
          </div>
        </form>
      </div>
    </>
  )
}
