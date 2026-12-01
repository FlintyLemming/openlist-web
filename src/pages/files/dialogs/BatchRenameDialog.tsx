import { createMemo, createSignal, For, Show } from 'solid-js'
import { t } from '~/i18n'
import { previewRename, type RenamePair, type RenameRule } from '~/lib/rename'
import { Dialog, openModal } from '~/ui/Dialog'
import { Checkbox, Radio, TextInput } from '~/ui/Field'

type Mode = RenameRule['kind']

const MODES: [Mode, 'ops.mode_replace' | 'ops.mode_affix' | 'ops.mode_seq'][] = [
  ['replace', 'ops.mode_replace'],
  ['affix', 'ops.mode_affix'],
  ['sequence', 'ops.mode_seq'],
]

const toInt = (v: string, fallback: number) => (Number.isFinite(Number(v)) && v.trim() !== '' ? Math.trunc(Number(v)) : fallback)

/**
 * Spec §8.8: three modes, names computed here, a preview table, and no way to run while any row clashes. `existing` is
 * every name in the folder (or why it could not be read); nothing can run before it has arrived.
 */
export function batchRenameDialog(o: { names: string[]; existing: Promise<string[] | { error: string }> }): Promise<RenamePair[] | null> {
  return openModal<RenamePair[] | null>((done) => {
    const [taken, setTaken] = createSignal<string[] | null>(null)
    const [checkError, setCheckError] = createSignal('')
    void o.existing.then((v) => (Array.isArray(v) ? setTaken(v) : setCheckError(v.error)))
    const [mode, setMode] = createSignal<Mode>('replace')
    const [find, setFind] = createSignal('')
    const [repl, setRepl] = createSignal('')
    const [regex, setRegex] = createSignal(false)
    const [cs, setCs] = createSignal(true)
    const [prefix, setPrefix] = createSignal('')
    const [suffix, setSuffix] = createSignal('')
    const [tpl, setTpl] = createSignal('{name}-{n:2}{ext}')
    const [start, setStart] = createSignal('1')
    const [step, setStep] = createSignal('1')

    const rule = (): RenameRule =>
      mode() === 'replace'
        ? { kind: 'replace', find: find(), replace: repl(), regex: regex(), caseSensitive: cs() }
        : mode() === 'affix'
          ? { kind: 'affix', prefix: prefix(), suffix: suffix() }
          : { kind: 'sequence', template: tpl(), start: toInt(start(), 1), step: toInt(step(), 1) }
    const rows = createMemo(() => previewRename(o.names, rule(), taken() ?? []))
    const changed = () => rows().filter((r) => !r.unchanged)
    const clash = () => rows().some((r) => r.conflict)
    const hint = () =>
      checkError()
        ? `${t('ops.rename_check_failed')}: ${checkError()}`
        : taken() === null
          ? t('ops.rename_checking')
          : clash()
            ? t(rows().some((r) => r.cycle) ? 'ops.rename_cycle' : 'ops.conflict_hint')
            : changed().length === 0
              ? t('ops.no_change')
              : ''
    const ok = () => taken() !== null && !clash() && changed().length > 0
    const submit = () => ok() && done(changed().map((r) => ({ from: r.from, to: r.to })))

    const field = (label: string, value: () => string, set: (v: string) => void, first = false) => (
      <label class="dlg-label">
        <span>{label}</span>
        <TextInput value={value()} onInput={set} autofocus={first} />
      </label>
    )
    return (
      <Dialog
        open
        title={t('act.batchRename')}
        width={560}
        onClose={() => done(null)}
        onConfirm={submit}
        okText={t('ops.rename_n', { n: changed().length })}
        okDisabled={!ok()}
      >
        <div class="dlg-row" role="radiogroup">
          <For each={MODES}>
            {([m, key]) => <Radio name="rename-mode" label={t(key)} checked={mode() === m} onChange={() => setMode(m)} />}
          </For>
        </div>
        <Show when={mode() === 'replace'}>
          {field(t('ops.find'), find, setFind, true)}
          {field(t('ops.replace_with'), repl, setRepl)}
          <div class="dlg-row">
            <Checkbox checked={regex()} onChange={setRegex} label={t('ops.regex')} />
            <Checkbox checked={cs()} onChange={setCs} label={t('ops.case')} />
          </div>
        </Show>
        <Show when={mode() === 'affix'}>
          {field(t('ops.prefix'), prefix, setPrefix, true)}
          {field(t('ops.suffix'), suffix, setSuffix)}
        </Show>
        <Show when={mode() === 'sequence'}>
          {field(t('ops.template'), tpl, setTpl, true)}
          <div class="dlg-note">{t('ops.seq_hint')}</div>
          <div class="dlg-row">
            {field(t('ops.start'), start, setStart)}
            {field(t('ops.step'), step, setStep)}
          </div>
        </Show>
        <div class="dlg-cap">{t('ops.preview')}</div>
        <div class="rn-table" role="table">
          <div class="rn-row rn-head" role="row">
            <span>{t('ops.preview_from')}</span>
            <span>{t('ops.preview_to')}</span>
          </div>
          <For each={rows()}>
            {(r) => (
              <div class="rn-row" classList={{ bad: r.conflict, same: r.unchanged }} role="row">
                <span title={r.from}>{r.from}</span>
                <span title={r.to}>{r.to}</span>
              </div>
            )}
          </For>
        </div>
        <div class="dlg-error" role="status">{hint()}</div>
      </Dialog>
    )
  })
}
