import { createSignal, Match, onCleanup, onMount, Show, Switch } from 'solid-js'
import { fsList } from '~/api/fs'
import type { Resp } from '~/api/http'
import { fetchOk, HttpError } from '~/api/raw'
import type { FsListData, Obj } from '~/api/types'
import { authHeader, createMeter } from '~/api/upload'
import { appConfig } from '~/config'
import { t } from '~/i18n'
import { formatSize } from '~/lib/format'
import { proxyUrl } from '~/lib/links'
import { basename, dirname } from '~/lib/path'
import { ZipError } from '~/lib/zip'
import { storedPasswordFor } from '~/state/files'
import { me, onAccountReset, setting } from '~/state/session'
import { Button } from '~/ui/Button'
import { confirmDialog, Dialog, openModal } from '~/ui/Dialog'
import { InfoBar, ProgressBar, Spinner } from '~/ui/Feedback'
import { toast } from '~/ui/Toast'
import { copyLines, linkOf } from '../fileOps'
import { collect, CollectError, zipNameFor, type PackFile, type PackPlan } from './collect'
import { canStreamToDisk, oneByOne, pickZipTarget, writeZip } from './save'

export interface PackageSource {
  list(path: string, signal: AbortSignal): Promise<Resp<FsListData>>
  link(f: PackFile): string
  open(f: PackFile, signal: AbortSignal): Promise<ReadableStream<Uint8Array>>
}

let current: AbortController | null = null
onAccountReset(() => current?.abort())

const emptyStream = () => new ReadableStream<Uint8Array>({ start(c) { c.close() } })
const isAbort = (e: unknown) => (e instanceof DOMException || e instanceof Error) && e.name === 'AbortError'

/** File-space source: lists with per-folder passwords, links via `/d`, and streams via same-origin `/p?…&force`. */
export function fileSpaceSource(): PackageSource {
  return {
    list: (path, signal) => fsList({ path, password: storedPasswordFor(path), perPage: 0 }, signal),
    link: (f) => linkOf(dirname(f.path), { name: basename(f.path), sign: f.sign }),
    async open(f, signal) {
      const ctx = { apiBase: appConfig.apiBase, userBasePath: me()?.base_path ?? '/' }
      const url = proxyUrl(ctx, f.path, f.sign) + (f.sign ? '&' : '?') + 'force'
      const r = await fetchOk(url, { headers: authHeader(), signal })
      return r.body ?? emptyStream()
    },
  }
}

type Stage =
  | { kind: 'listing'; count: number }
  | { kind: 'ready'; plan: PackPlan }
  | { kind: 'writing'; plan: PackPlan; index: number; name: string; bytes: number; speed: number }
  | { kind: 'error'; message: string }

function writeErrorMessage(zipName: string, e: unknown): string {
  const name = basename(zipName)
  if (e instanceof ZipError) {
    const entry = basename(e.entryName) || name
    return e.code === 'entry_too_large' ? t('pkg.zip_too_large', { name: entry }) : t('pkg.zip_missing_opener', { name: entry })
  }
  if (e instanceof HttpError) return e.status === 403 ? t('pkg.refused', { name }) : t('pkg.http', { name, status: e.status })
  if (e instanceof Error && (e.message === t('common.network_error') || e instanceof TypeError)) return t('pkg.net', { name })
  const msg = e instanceof Error ? e.message : t('ops.failed')
  return name ? t('common.kv', { k: name, v: msg }) : msg
}

/** Lists `objs` under `dir`, then streams them into a ZIP file or falls back to one-by-one downloads (spec §8.10). */
export function packageDownload(o: { dir: string; objs: readonly Obj[]; source: PackageSource }): Promise<void> {
  return openModal<void>((done) => {
    const ctrl = new AbortController()
    current?.abort()
    current = ctrl

    const [stage, setStage] = createSignal<Stage>({ kind: 'listing', count: 0 })
    let closed = false
    let asking = false
    let unloadHandler: ((e: BeforeUnloadEvent) => void) | null = null

    const clearUnload = () => {
      if (!unloadHandler) return
      window.removeEventListener('beforeunload', unloadHandler)
      unloadHandler = null
    }

    const close = () => {
      if (closed) return
      closed = true
      clearUnload()
      if (current === ctrl) current = null
      done()
    }

    const onAbort = () => {
      const k = stage().kind
      if (k === 'ready' || k === 'error') close()
    }
    ctrl.signal.addEventListener('abort', onAbort, { once: true })

    onCleanup(() => {
      ctrl.signal.removeEventListener('abort', onAbort)
      clearUnload()
      if (current === ctrl) current = null
    })

    onMount(async () => {
      try {
        const plan = await collect(o.dir, o.objs, {
          list: o.source.list,
          signal: ctrl.signal,
          onCount: (count) => setStage({ kind: 'listing', count }),
        })
        if (ctrl.signal.aborted) return close()
        setStage({ kind: 'ready', plan })
      } catch (e) {
        if (ctrl.signal.aborted || isAbort(e)) return close()
        const message = e instanceof CollectError ? t('pkg.list_failed', { path: e.path, msg: e.message }) : (e instanceof Error ? e.message : t('ops.failed'))
        setStage({ kind: 'error', message })
      }
    })

    async function requestClose(): Promise<void> {
      if (stage().kind === 'writing') {
        if (asking) return
        asking = true
        try {
          const ok = await confirmDialog({ title: t('pkg.title'), message: t('pkg.cancel_q'), danger: true })
          if (ok && stage().kind === 'writing') ctrl.abort()
        } finally {
          asking = false
        }
        return
      }
      ctrl.abort()
      close()
    }

    async function startZip(plan: PackPlan): Promise<void> {
      const name = zipNameFor(o.dir, o.objs, setting('site_title') || 'OpenList')
      let target: FileSystemWritableFileStream | null
      try {
        target = await pickZipTarget(name)
      } catch (e) {
        setStage({ kind: 'error', message: e instanceof Error ? e.message : t('ops.failed') })
        return
      }
      if (!target) return
      if (ctrl.signal.aborted) {
        await target.abort(ctrl.signal.reason).catch(() => {})
        return close()
      }

      const meter = createMeter(plan.bytes)
      let activeFile = plan.files[0]?.zipName ?? ''
      setStage({ kind: 'writing', plan, index: 0, name: activeFile, bytes: 0, speed: 0 })
      unloadHandler = (e: BeforeUnloadEvent) => {
        e.preventDefault()
        e.returnValue = t('pkg.leave')
      }
      window.addEventListener('beforeunload', unloadHandler)

      try {
        await writeZip(plan, target, {
          open: o.source.open,
          signal: ctrl.signal,
          onProgress(p) {
            activeFile = p.name
            const [, speed] = meter(p.bytes)
            setStage({ kind: 'writing', plan, index: p.index, name: p.name, bytes: p.bytes, speed })
          },
        })
        if (ctrl.signal.aborted) return close()
        close()
        toast.success(t('pkg.saved', { name }))
      } catch (e) {
        clearUnload()
        if (ctrl.signal.aborted || isAbort(e)) return close()
        setStage({ kind: 'error', message: writeErrorMessage(activeFile, e) })
      }
    }

    function startOneByOne(plan: PackPlan): void {
      const bg = new AbortController()
      current = bg
      close()
      void oneByOne(plan.files, o.source.link, undefined, bg.signal).finally(() => {
        if (current === bg) current = null
      })
    }

    const canStream = canStreamToDisk()

    return (
      <Dialog
        open
        title={t('pkg.title')}
        width={460}
        onClose={() => void requestClose()}
        footer={
          <Show
            when={stage().kind === 'error'}
            fallback={<Button onClick={() => void requestClose()}>{t('common.cancel')}</Button>}
          >
            <Button variant="primary" onClick={close}>{t('common.close')}</Button>
          </Show>
        }
      >
        <Switch>
          <Match when={stage().kind === 'listing' ? (stage() as Extract<Stage, { kind: 'listing' }>) : null}>
            {(s) => (
              <div class="pkg-listing">
                <Spinner />
                <span>{t('pkg.listing', { n: s().count })}</span>
              </div>
            )}
          </Match>
          <Match when={stage().kind === 'ready' ? (stage() as Extract<Stage, { kind: 'ready' }>) : null}>
            {(s) => (
              <>
                <p class="dlg-msg">
                  {t('pkg.summary', { n: s().plan.files.length, size: formatSize(s().plan.bytes) })}
                  <Show when={s().plan.emptyDirs.length > 0}>{t('pkg.empty_dirs', { k: s().plan.emptyDirs.length })}</Show>
                </p>
                <Show when={!canStream}>
                  <p class="pkg-note">{t('pkg.no_stream')}</p>
                </Show>
                <div class="pkg-actions">
                  <Show when={canStream}>
                    <Button variant="primary" icon="download" onClick={() => void startZip(s().plan)}>
                      {t('pkg.save_zip')}
                    </Button>
                  </Show>
                  <Button disabled={s().plan.files.length === 0} onClick={() => startOneByOne(s().plan)}>
                    {t('pkg.one_by_one', { n: s().plan.files.length })}
                  </Button>
                  <Button disabled={s().plan.files.length === 0} onClick={() => void copyLines(s().plan.files.map(o.source.link))}>
                    {t('pkg.copy_all')}
                  </Button>
                </div>
              </>
            )}
          </Match>
          <Match when={stage().kind === 'writing' ? (stage() as Extract<Stage, { kind: 'writing' }>) : null}>
            {(s) => {
              const pct = () => (s().plan.bytes > 0 ? (s().bytes / s().plan.bytes) * 100 : 100)
              return (
                <>
                  <ProgressBar value={pct()} label={t('pkg.title')} />
                  <div class="pkg-meta">
                    <Show when={s().plan.files.length > 0}>
                      <span class="pkg-file" title={s().name}>
                        {t('pkg.progress', { i: s().index + 1, n: s().plan.files.length, name: s().name })}
                      </span>
                    </Show>
                    <span class="pkg-stat">
                      {formatSize(s().bytes)} / {formatSize(s().plan.bytes)}
                      {s().speed > 0 ? ` · ${formatSize(s().speed)}/s` : ''}
                    </span>
                  </div>
                </>
              )
            }}
          </Match>
          <Match when={stage().kind === 'error' ? (stage() as Extract<Stage, { kind: 'error' }>) : null}>
            {(s) => <InfoBar role="alert">{s().message}</InfoBar>}
          </Match>
        </Switch>
      </Dialog>
    )
  })
}
