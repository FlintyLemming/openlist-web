import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js'
import { settingList } from '~/api/admin'
import { offlineTools } from '~/api/offline'
import { t } from '~/i18n'
import { loc } from '~/state/router'
import { Button } from '~/ui/Button'
import { InfoBar, Spinner } from '~/ui/Feedback'
import { ToolCard } from './ToolCard'
import { TOOLS, toolStatus } from './tools'

export interface DownloadersProps {
  onChanged?: (state: { ready: ReadonlySet<string>; values: Record<string, string> }) => void
}

export function Downloaders(props: DownloadersProps) {
  const [values, setValues] = createSignal<Record<string, string>>({})
  const [ready, setReady] = createSignal<ReadonlySet<string>>(new Set())
  const [loading, setLoading] = createSignal(true)
  const [error, setError] = createSignal('')
  const cards = new Map<string, HTMLElement>()
  let alive = true
  onCleanup(() => (alive = false))

  const load = async () => {
    setError('')
    const [settingsRes, toolsRes] = await Promise.all([settingList(5), offlineTools()])
    if (!alive) return
    if (settingsRes.code !== 200) {
      setError(settingsRes.message || t('ops.failed'))
      setLoading(false)
      return
    }
    const map: Record<string, string> = {}
    for (const item of settingsRes.data ?? []) map[item.key] = item.value
    const readySet = new Set(toolsRes.code === 200 ? (toolsRes.data ?? []) : [])
    setValues(map)
    setReady(readySet)
    setLoading(false)
    props.onChanged?.({ ready: readySet, values: map })
  }

  void load()

  createEffect(() => {
    const target = loc().query.get('tool')
    if (loading() || error() || !target) return
    const card = cards.get(target)
    if (!card) return
    card.scrollIntoView?.({ block: 'nearest' })
    card.querySelector<HTMLElement>('input, textarea, select')?.focus()
  })

  return (
    <div class="dl-page">
      <header class="dl-head">
        <h1 class="dl-title">{t('dl.title')}</h1>
        <p class="dl-page-note">{t('dl.page_note')}</p>
      </header>
      <Show when={loading()}>
        <div class="dl-center"><Spinner /></div>
      </Show>
      <Show when={!loading() && error()}>
        <InfoBar role="alert">
          <div class="dlg-notools">
            <span>{error()}</span>
            <Button onClick={() => { setLoading(true); void load() }}>{t('common.retry')}</Button>
          </div>
        </InfoBar>
      </Show>
      <Show when={!loading() && !error()}>
        <div class="dl-grid">
          <For each={TOOLS}>
            {(def) => (
              <ToolCard
                def={def}
                status={toolStatus(def, ready(), values())}
                values={values()}
                onSaved={load}
                ref={(el) => cards.set(def.name, el)}
              />
            )}
          </For>
        </div>
      </Show>
    </div>
  )
}
