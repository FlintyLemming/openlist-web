import { createEffect, createMemo, createSignal, For, on, onCleanup, Show } from 'solid-js'
import { addOfflineDownload, offlineTools, type DeletePolicy } from '~/api/offline'
import { t } from '~/i18n'
import { countKinds, ED2K_TOOLS, linkKind, splitLinks, supportedBy, torrentToMagnet } from '~/lib/magnet'
import { joinPath } from '~/lib/path'
import { TYPES_OF } from '~/lib/task-state'
import { dir } from '~/state/files'
import { prefs, setPref } from '~/state/prefs'
import { navigate } from '~/state/router'
import { isAdmin, me } from '~/state/session'
import { tasks } from '~/state/tasks'
import { Button } from '~/ui/Button'
import { Dialog, openModal } from '~/ui/Dialog'
import { InfoBar, Spinner } from '~/ui/Feedback'
import { Radio, Select } from '~/ui/Field'
import { FileIcon } from '~/ui/FileIcon'
import { pickFolder } from '~/ui/FolderPicker'
import { toast } from '~/ui/Toast'
import { readLastDir, writeLastDir } from './lastDir'
import { toolLabel } from './tools'

const MAX_TORRENT = 10 * 1024 * 1024
const isTorrent = (f: File) => /\.torrent$/i.test(f.name) || f.type === 'application/x-bittorrent'

function readFileBytes(f: File): Promise<Uint8Array> {
  if (typeof f.arrayBuffer === 'function') return f.arrayBuffer().then((b) => new Uint8Array(b))
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer))
    r.onerror = () => reject(r.error)
    r.readAsArrayBuffer(f)
  })
}

async function torrentsToMagnets(files: FileList | File[]): Promise<{ magnets: string[]; error: string }> {
  const magnets: string[] = []
  let error = ''
  for (const f of Array.from(files)) {
    if (!isTorrent(f)) { error = t('offline.only_torrent'); continue }
    if (f.size > MAX_TORRENT) { error = t('offline.bad_torrent', { name: f.name }); continue }
    try { magnets.push(await torrentToMagnet(await readFileBytes(f))) } catch { error = t('offline.bad_torrent', { name: f.name }) }
  }
  return { magnets, error }
}

const KIND_KEYS = [
  ['magnet', 'offline.kind_magnet'],
  ['http', 'offline.kind_http'],
  ['ed2k', 'offline.kind_ed2k'],
  ['other', 'offline.kind_other'],
] as const

function summarizeKinds(urls: readonly string[]): string {
  const c = countKinds(urls)
  return KIND_KEYS.filter(([k]) => c[k] > 0).map(([k, key]) => `${t(key)} ${c[k]}`).join(' · ')
}

/** Modal dialog to enqueue offline downloads, with .torrent drag-and-drop / picker conversion. */
export function newDownloadDialog(o?: { dir?: string }): Promise<number> {
  return openModal<number>((done) => {
    let closed = false
    const close = (n: number) => {
      if (closed) return
      closed = true
      done(n)
    }

    const [text, setText] = createSignal('')
    const [saveDir, setSaveDir] = createSignal(o?.dir || readLastDir() || dir.data()?.path || '/')
    const [tools, setTools] = createSignal<string[]>([])
    const [loading, setLoading] = createSignal(true)
    const [loadErr, setLoadErr] = createSignal('')
    const [retryTick, setRetryTick] = createSignal(0)
    const [tool, setTool] = createSignal('')
    const [policy, setPolicy] = createSignal<DeletePolicy>(prefs.offlinePolicy)
    const [busy, setBusy] = createSignal(false)
    const [submitErr, setSubmitErr] = createSignal('')
    const [dropErr, setDropErr] = createSignal('')
    const [dragging, setDragging] = createSignal(false)
    let dragDepth = 0
    let fileInput!: HTMLInputElement

    createEffect(
      on([saveDir, retryTick], ([d]) => {
        const ctrl = new AbortController()
        onCleanup(() => ctrl.abort())
        setLoading(true)
        setLoadErr('')
        void offlineTools(joinPath(me()?.base_path ?? '/', d), ctrl.signal).then((r) => {
          if (ctrl.signal.aborted || closed) return
          setLoading(false)
          if (r.code !== 200) {
            setTools([])
            setTool('')
            setLoadErr(r.message || t('ops.failed'))
            return
          }
          const list = r.data ?? []
          setTools(list)
          const cur = tool()
          const next = list.includes(cur) ? cur : list.includes(prefs.offlineTool) ? prefs.offlineTool : (list[0] ?? '')
          setTool(next)
          if (next !== 'SimpleHttp' && policy() === 'upload_download_stream') setPolicy('delete_on_upload_succeed')
        })
      }),
    )

    createEffect(() => {
      if (tool() && tool() !== 'SimpleHttp' && policy() === 'upload_download_stream') setPolicy('delete_on_upload_succeed')
    })

    const links = createMemo(() => splitLinks(text()))
    const counts = createMemo(() => countKinds(links()))
    const hasEd2kTool = createMemo(() => tools().some((x) => ED2K_TOOLS.includes(x)))
    const ready = () => !loading() && !loadErr()
    const ed2kBlocked = () => ready() && counts().ed2k > 0 && !hasEd2kTool()
    const ed2kHint = () => ready() && counts().ed2k > 0 && hasEd2kTool()
    const simpleHttpBlocked = () =>
      ready() && tool() === 'SimpleHttp' && links().some((u) => {
        const k = linkKind(u)
        return k !== 'http' && k !== 'ed2k'
      })

    const canSubmit = createMemo(
      () => !busy() && ready() && links().length > 0 && !!tool() && links().every((u) => supportedBy(tool(), u, tools())),
    )

    const policyOptions = createMemo(() => {
      const base: { value: DeletePolicy; label: string }[] = [
        { value: 'delete_on_upload_succeed', label: t('offline.p_succeed') },
        { value: 'delete_on_upload_failed', label: t('offline.p_failed') },
        { value: 'delete_never', label: t('offline.p_never') },
        { value: 'delete_always', label: t('offline.p_always') },
      ]
      if (tool() === 'SimpleHttp') base.push({ value: 'upload_download_stream', label: t('offline.p_stream') })
      return base
    })

    const ingestTorrents = async (files: FileList | File[]) => {
      setDropErr('')
      setSubmitErr('')
      const { magnets, error } = await torrentsToMagnets(files)
      if (closed) return
      if (magnets.length) setText((prev) => (prev.trim() ? prev.replace(/\s+$/, '') + '\n' : '') + magnets.join('\n'))
      if (error) setDropErr(error)
    }

    const browse = async () => {
      const picked = await pickFolder({ title: t('offline.save_to'), initial: saveDir() })
      if (!closed && picked !== null) setSaveDir(picked)
    }

    const submit = async () => {
      if (!canSubmit()) return
      const [list, path, curTool, curPolicy] = [links(), saveDir(), tool(), policy()]
      setBusy(true)
      setSubmitErr('')
      setDropErr('')
      for (let i = 0; i < list.length; i++) {
        const r = await addOfflineDownload({ path, urls: [list[i]!], tool: curTool, policy: curPolicy })
        if (closed) return
        if (r.code !== 200) {
          setText(list.slice(i).join('\n'))
          const msg = r.message || t('ops.failed')
          setSubmitErr(i === 0 ? msg : t('offline.partial', { n: i, k: i + 1, msg }))
          setBusy(false)
          void tasks.refreshUndone(TYPES_OF.offline)
          return
        }
      }
      writeLastDir(path)
      setPref('offlineTool', curTool)
      setPref('offlinePolicy', curPolicy)
      void tasks.refreshUndone(TYPES_OF.offline)
      close(list.length)
      toast.success(t('offline.added', { n: list.length }), {
        label: t('ops.view_tasks'),
        onClick: () => navigate('/@transfer/offline'),
      })
    }

    const stopDrag = (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
    }

    return (
      <Dialog open width={560} title={t('offline.title')} okDisabled={!canSubmit()} onClose={() => close(0)} onConfirm={() => void submit()}>
        <div
          class="dlg-offline"
          classList={{ 'dlg-drop-over': dragging() }}
          onDragEnter={(e) => { stopDrag(e); dragDepth++; setDragging(true) }}
          onDragOver={stopDrag}
          onDragLeave={(e) => { stopDrag(e); dragDepth = Math.max(0, dragDepth - 1); if (dragDepth === 0) setDragging(false) }}
          onDrop={(e) => { stopDrag(e); dragDepth = 0; setDragging(false); if (e.dataTransfer?.files?.length) void ingestTorrents(e.dataTransfer.files) }}
        >
          <div class="dlg-links-head">
            <label for="olw-dl-links" class="dlg-links-lb">{t('offline.links_label')}</label>
            <button type="button" class="dlg-link-btn" onClick={() => fileInput.click()}>{t('offline.add_torrent')}</button>
          </div>
          <textarea
            id="olw-dl-links"
            class="dlg-links"
            value={text()}
            disabled={busy()}
            spellcheck={false}
            onInput={(e) => { setText(e.currentTarget.value); setSubmitErr(''); setDropErr('') }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.isComposing) {
                e.preventDefault()
                void submit()
              }
            }}
          />
          <div class="dlg-hint">
            <span />
            <Show when={links().length > 0}>
              <span>{t('offline.recognized', { n: links().length, kinds: summarizeKinds(links()) })}</span>
            </Show>
          </div>
          <Show when={ed2kHint()}><div class="dlg-ed2k-hint">{t('offline.ed2k_hint')}</div></Show>
          <Show when={ed2kBlocked()}><div class="dlg-error" role="alert">{t('offline.ed2k_none')}</div></Show>
          <Show when={simpleHttpBlocked()}><div class="dlg-error" role="alert">{t('offline.simplehttp_only')}</div></Show>
          <Show when={dropErr()}><div class="dlg-error" role="alert">{dropErr()}</div></Show>
          <Show when={submitErr()}><div class="dlg-error" role="alert">{submitErr()}</div></Show>

          <div class="dlg-row">
            <span class="dlg-k">{t('offline.save_to')}</span>
            <div class="dlg-path">
              <FileIcon kind="folder" size={16} />
              <span title={saveDir()}>{saveDir()}</span>
            </div>
            <Button disabled={busy()} onClick={() => void browse()}>{t('offline.browse')}</Button>
          </div>

          <div class="dlg-row">
            <span class="dlg-k">{t('offline.tool')}</span>
            <div class="dlg-tools-slot">
              <Show when={loading()}><Spinner /></Show>
              <Show when={!loading() && loadErr()}>
                <div class="dlg-tool-err">
                  <span role="alert">{loadErr()}</span>
                  <Button onClick={() => setRetryTick((n) => n + 1)}>{t('common.retry')}</Button>
                </div>
              </Show>
              <Show when={ready() && tools().length === 0}>
                <InfoBar>
                  <div class="dlg-notools">
                    <span>{t('offline.no_tools')}</span>
                    <Show when={isAdmin()}>
                      <Button onClick={() => { close(0); navigate('/@transfer/downloaders') }}>{t('offline.go_settings')}</Button>
                    </Show>
                  </div>
                </InfoBar>
              </Show>
              <Show when={ready() && tools().length > 0}>
                <div class="dlg-rad" role="radiogroup" aria-label={t('offline.tool')}>
                  <For each={tools()}>
                    {(name) => (
                      <Radio name="olw-dl-tool" label={toolLabel(name)} checked={tool() === name} disabled={busy()} onChange={() => setTool(name)} />
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </div>

          <div class="dlg-row">
            <span class="dlg-k">{t('offline.temp')}</span>
            <div class="dlg-sel">
              <Select aria-label={t('offline.temp')} value={policy()} options={policyOptions()} disabled={busy()} onChange={(v) => setPolicy(v as DeletePolicy)} />
            </div>
          </div>
          <div class="dlg-note">{t('offline.temp_note')}</div>

          {/* Keep hidden file input after the links textarea so Dialog autofocus lands on textarea.dlg-links. */}
          <input
            ref={fileInput}
            type="file"
            class="dlg-file-in"
            accept=".torrent,application/x-bittorrent"
            multiple
            onChange={(e) => {
              if (e.currentTarget.files?.length) void ingestTorrents(e.currentTarget.files)
              e.currentTarget.value = ''
            }}
          />
        </div>
      </Dialog>
    )
  })
}
