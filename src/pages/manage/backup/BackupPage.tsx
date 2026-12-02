import { createEffect, createMemo, createSignal, createUniqueId, For, on, onCleanup, Show } from 'solid-js'
import { settingList, settingSave } from '~/api/admin'
import { metaCreate, metaList, metaUpdate } from '~/api/meta'
import { shareCreate, shareList, shareUpdate } from '~/api/share'
import { storageCreate, storageList, storageUpdate } from '~/api/storage'
import { userCreate, userList, userUpdate } from '~/api/user'
import {
  BACKUP_SECTIONS, BackupExportError, exportBackup, parseBackupFile, restoreBackup,
  type BackupApi, type BackupSection, type OpenListBackup, type RestoreEntry,
} from '~/lib/backup'
import { invalidateRootIcons } from '~/pages/files/rootIcons'
import { dir } from '~/state/files'
import { account, me, refreshPublicSettings } from '~/state/session'
import { Button, IconButton } from '~/ui/Button'
import { confirmDialog } from '~/ui/Dialog'
import { InfoBar } from '~/ui/Feedback'
import { Checkbox, Switch, TextInput } from '~/ui/Field'
import { resetTree } from '~/ui/FolderTree'
import { toast } from '~/ui/Toast'
import { tm, type ManageKey } from '../i18n'

const SEC_KEY: Record<BackupSection, ManageKey> = {
  settings: 'backup.sec_settings', users: 'backup.sec_users', storages: 'backup.sec_storages',
  metas: 'backup.sec_metas', shares: 'backup.sec_shares',
}

const backupApi: BackupApi = {
  settingList, settingSave, userList, userCreate, userUpdate,
  storageList, storageCreate, storageUpdate, metaList, metaCreate, metaUpdate,
  shareList, shareCreate, shareUpdate,
}

function downloadJson(filename: string, data: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text()
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result ?? ''))
    r.onerror = () => reject(r.error ?? new Error('Read failed'))
    r.readAsText(file)
  })
}

const toggleInSet = (prev: Set<BackupSection>, sec: BackupSection, on: boolean): Set<BackupSection> => {
  const next = new Set(prev)
  on ? next.add(sec) : next.delete(sec)
  return next
}

export default function BackupPage() {
  const exportPwdId = createUniqueId()
  const unlockPwdId = createUniqueId()
  let fileEl: HTMLInputElement | undefined
  let alive = true
  onCleanup(() => { alive = false })

  const [exportSet, setExportSet] = createSignal<Set<BackupSection>>(new Set(BACKUP_SECTIONS))
  const [exportPwd, setExportPwd] = createSignal('')
  const [showExportPwd, setShowExportPwd] = createSignal(false)
  const [exporting, setExporting] = createSignal(false)

  const [fileName, setFileName] = createSignal('')
  const [rawText, setRawText] = createSignal('')
  const [isEncrypted, setIsEncrypted] = createSignal(false)
  const [needUnlock, setNeedUnlock] = createSignal(false)
  const [unlockPwd, setUnlockPwd] = createSignal('')
  const [parseErr, setParseErr] = createSignal('')
  const [parsed, setParsed] = createSignal<OpenListBackup | null>(null)
  const [restoreSet, setRestoreSet] = createSignal<Set<BackupSection>>(new Set())
  const [override, setOverride] = createSignal(false)
  const [restoring, setRestoring] = createSignal(false)
  const [results, setResults] = createSignal<RestoreEntry[] | null>(null)

  const resetRestore = () => {
    setFileName(''); setRawText(''); setIsEncrypted(false); setNeedUnlock(false)
    setUnlockPwd(''); setParseErr(''); setParsed(null); setRestoreSet(new Set<BackupSection>())
    setOverride(false); setResults(null)
  }

  createEffect(on(account, resetRestore, { defer: true }))

  const selectedExport = createMemo(() => BACKUP_SECTIONS.filter((s) => exportSet().has(s)))
  const selectedRestore = createMemo(() => BACKUP_SECTIONS.filter((s) => restoreSet().has(s)))
  const summary = createMemo(() => {
    const list = results()
    if (!list) return null
    let ok = 0, skip = 0, fail = 0
    for (const e of list) if (e.skipped) skip++; else if (e.ok) ok++; else fail++
    return { ok, skip, fail }
  })

  const applyParsed = (data: OpenListBackup, encrypted: boolean) => {
    setParsed(data); setIsEncrypted(encrypted); setNeedUnlock(false); setParseErr(''); setResults(null)
    setRestoreSet(new Set(BACKUP_SECTIONS.filter((s) => data[s].length > 0)))
  }

  const errToast = (key: ManageKey, e: unknown) => {
    if (e instanceof BackupExportError) {
      const secErr = tm('backup.err_export_section', { name: tm(SEC_KEY[e.section]) })
      if (key === 'backup.export_fail') {
        toast.error(e.serverMessage ? `${secErr}: ${e.serverMessage}` : secErr)
      } else {
        const detail = e.serverMessage || secErr
        toast.error(`${tm(key)}: ${detail}`)
      }
      return
    }
    const msg = e instanceof Error ? e.message : ''
    toast.error(msg ? `${tm(key)}: ${msg}` : tm(key))
  }

  const entryMessage = (e: RestoreEntry): string => {
    if (e.skipped) return tm('backup.skipped_self')
    if (e.message) return e.message
    if (e.errorCode === 'load_section_failed') return tm('backup.err_load_section', { name: tm(SEC_KEY[e.section]) })
    return ''
  }

  async function onExport(): Promise<void> {
    const sections = selectedExport()
    if (exporting() || sections.length === 0) return
    const who = account()
    setExporting(true)
    try {
      const data = await exportBackup({ sections, password: exportPwd(), api: backupApi })
      if (!alive || account() !== who) return
      downloadJson(`openlist_backup_${Date.now()}.json`, data)
      toast.success(tm('backup.export_ok'))
    } catch (e) {
      if (alive && account() === who) errToast('backup.export_fail', e)
    } finally {
      if (alive && account() === who) setExporting(false)
    }
  }

  async function onPickFile(e: Event & { currentTarget: HTMLInputElement }): Promise<void> {
    const file = e.currentTarget.files?.[0]
    e.currentTarget.value = ''
    if (!file) return
    const who = account()
    resetRestore()
    setFileName(file.name)
    let text: string
    try { text = await readFileText(file) } catch {
      if (alive && account() === who) setParseErr(tm('backup.err_invalid_json'))
      return
    }
    if (!alive || account() !== who) return
    setRawText(text)
    const res = parseBackupFile(text, '')
    if (res.ok) applyParsed(res.data, res.encrypted)
    else if (res.reason === 'need_password') { setIsEncrypted(true); setNeedUnlock(true) }
    else setParseErr(tm('backup.err_invalid_json'))
  }

  function onUnlock(e: Event): void {
    e.preventDefault()
    const res = parseBackupFile(rawText(), unlockPwd())
    if (res.ok) applyParsed(res.data, res.encrypted)
    else if (res.reason === 'invalid_json') { setNeedUnlock(false); setParseErr(tm('backup.err_invalid_json')) }
    else setParseErr(tm('backup.err_wrong_password'))
  }

  async function onRestore(): Promise<void> {
    const data = parsed()
    const sections = selectedRestore()
    if (!data || sections.length === 0 || restoring()) return
    const ok = await confirmDialog({
      title: tm('backup.restore_confirm_title'),
      message: override() ? tm('backup.restore_confirm_override') : tm('backup.restore_confirm_msg'),
      okText: tm('backup.restore_btn'), danger: true,
    })
    if (!ok || !alive) return
    const who = account(), cur = me()
    setRestoring(true); setResults(null)
    try {
      const entries = await restoreBackup({
        data, sections, override: override(), currentUserId: cur?.id ?? 0, currentUsername: cur?.username ?? '',
        onBeforeOverride: override()
          ? async () => downloadJson(`openlist_backup_${Date.now()}.json`, await exportBackup({ sections: BACKUP_SECTIONS, password: '', api: backupApi }))
          : undefined,
        api: backupApi,
      })
      if (!alive || account() !== who) return
      setResults(entries)
      void refreshPublicSettings()
      dir.invalidateTree('/'); resetTree('/'); invalidateRootIcons()
      toast.success(tm('backup.restore_done'))
    } catch (e) {
      if (alive && account() === who) errToast('backup.restore_fail', e)
    } finally {
      if (alive && account() === who) setRestoring(false)
    }
  }

  return (
    <>
      <div class="mg-head"><h1 class="mg-title">{tm('manage.backup')}</h1></div>

      <section class="mg-card">
        <h2 class="mg-card-title">{tm('backup.export_title')}</h2>
        <p class="mg-muted">{tm('backup.export_desc')}</p>
        <div class="mg-fields">
          <div class="mg-field">
            <span class="mg-field-lbl">{tm('backup.sections')}</span>
            <div class="mg-bk-grid">
              <For each={BACKUP_SECTIONS}>
                {(sec) => (
                  <Checkbox checked={exportSet().has(sec)} disabled={exporting()} label={tm(SEC_KEY[sec])} onChange={(on) => setExportSet((p) => toggleInSet(p, sec, on))} />
                )}
              </For>
            </div>
          </div>
          <div class="mg-field">
            <label class="mg-field-lbl" for={exportPwdId}>{tm('backup.password')}</label>
            <div class="mg-row">
              <TextInput id={exportPwdId} type={showExportPwd() ? 'text' : 'password'} value={exportPwd()} onInput={setExportPwd} placeholder={tm('backup.password_ph')} disabled={exporting()} autocomplete="new-password" />
              <IconButton icon={showExportPwd() ? 'eye-off' : 'eye'} label={showExportPwd() ? tm('mg.hide_secret') : tm('mg.show_secret')} onClick={() => setShowExportPwd((v) => !v)} />
            </div>
            <span class="mg-field-help">{tm('backup.password_hint')}</span>
          </div>
        </div>
        <div class="mg-acts">
          <Button variant="primary" icon="download" disabled={exporting() || selectedExport().length === 0} onClick={() => void onExport()}>
            {exporting() ? tm('backup.exporting') : tm('backup.export_btn')}
          </Button>
        </div>
      </section>

      <section class="mg-card">
        <h2 class="mg-card-title">{tm('backup.restore_title')}</h2>
        <p class="mg-muted">{tm('backup.restore_desc')}</p>
        <div class="mg-acts mg-bk-file">
          <input ref={fileEl} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={(e) => void onPickFile(e)} />
          <Button icon="upload" disabled={restoring()} onClick={() => fileEl?.click()}>{tm('backup.pick_file')}</Button>
          <Show when={fileName()}><span class="mg-bk-fname">{fileName()}</span></Show>
          <Show when={isEncrypted()}><span class="mg-bk-tag">{tm('backup.encrypted_badge')}</span></Show>
        </div>
        <Show when={parseErr()}>
          {(err) => <div class="mg-alert-box mg-alert-danger"><InfoBar role="alert">{err()}</InfoBar></div>}
        </Show>
        <Show when={needUnlock()}>
          <form class="mg-bk-unlock" onSubmit={onUnlock}>
            <label class="mg-field-lbl" for={unlockPwdId}>{tm('backup.unlock_pwd')}</label>
            <p class="mg-muted">{tm('backup.unlock_hint')}</p>
            <div class="mg-row">
              <TextInput id={unlockPwdId} type="password" value={unlockPwd()} onInput={setUnlockPwd} autocomplete="off" />
              <Button type="submit" variant="primary" disabled={!unlockPwd()}>{tm('backup.unlock_btn')}</Button>
            </div>
          </form>
        </Show>
        <Show when={parsed()}>
          {(data) => (
            <div class="mg-bk-prev">
              <span class="mg-field-lbl">{tm('backup.preview_title')}</span>
              <div class="mg-bk-grid">
                <For each={BACKUP_SECTIONS}>
                  {(sec) => (
                    <Checkbox
                      checked={restoreSet().has(sec)}
                      disabled={restoring() || data()[sec].length === 0}
                      label={tm('backup.sec_count', { name: tm(SEC_KEY[sec]), n: data()[sec].length })}
                      onChange={(on) => setRestoreSet((p) => toggleInSet(p, sec, on))}
                    />
                  )}
                </For>
              </div>
              <Switch checked={override()} disabled={restoring()} label={tm('backup.override')} onChange={setOverride} />
              <Show when={override()}>
                <div class="mg-alert-box mg-alert-warning"><InfoBar>{tm('backup.override_warn')}</InfoBar></div>
              </Show>
              <div class="mg-acts">
                <Button variant={override() ? 'danger' : 'primary'} disabled={restoring() || selectedRestore().length === 0} onClick={() => void onRestore()}>
                  {restoring() ? tm('backup.restoring') : tm('backup.restore_btn')}
                </Button>
              </div>
            </div>
          )}
        </Show>
        <Show when={results()}>
          {(list) => (
            <div class="mg-bk-res">
              <Show when={summary()}>{(s) => <div class="mg-bk-sum">{tm('backup.summary', s())}</div>}</Show>
              <Show when={list().length > 0}>
                <ul class="mg-bk-log">
                  <For each={list()}>
                    {(e) => (
                      <li class="mg-bk-row">
                        <span class="mg-bk-st" classList={{ ok: e.ok && !e.skipped, skip: !!e.skipped, bad: !e.ok }}>
                          {e.skipped ? tm('backup.st_skipped') : e.ok ? tm('backup.st_ok') : tm('backup.st_failed')}
                        </span>
                        <span class="mg-bk-sec">{tm(SEC_KEY[e.section])}</span>
                        <Show when={e.label}>
                          <span class="mg-bk-lbl">{e.label}</span>
                        </Show>
                        <Show when={entryMessage(e)}>
                          {(msg) => <span class="mg-bk-msg">{msg()}</span>}
                        </Show>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            </div>
          )}
        </Show>
      </section>
    </>
  )
}
