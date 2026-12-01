import { createMemo, createResource, Show } from 'solid-js'
import { appConfig } from '~/config'
import { t } from '~/i18n'
import { proxyUrl } from '~/lib/links'
import { joinPath } from '~/lib/path'
import type { DirData } from '~/state/files'
import { prefs, setPref } from '~/state/prefs'
import { me, settingBool, token } from '~/state/session'
import { Icon } from '~/ui/Icon'
import { Markdown } from '~/ui/Markdown'
import { readmeSource } from './readme'

/** The folder's `header` text, shown above the list. */
export function HeaderBlock(props: { d: DirData }) {
  return (
    <Show when={props.d.header}>
      <div class="rm-box rm-head">
        <Markdown source={props.d.header} />
      </div>
    </Show>
  )
}

/** `key` is the URL plus the file's size and date: a save or an overwrite keeps the URL (signs never expire). */
async function fetchText(key: string): Promise<string> {
  const url = key.slice(0, key.indexOf('\n'))
  // /p answers without Cache-Control: the browser could otherwise hand back the text it had before the change.
  const r = await fetch(url, { cache: 'no-cache', headers: token() ? { Authorization: token() } : {} })
  if (!r.ok) throw new Error(String(r.status))
  return r.text()
}

/** The folder's readme below the list; collapsible, and the choice is remembered. */
export function ReadmeBlock(props: { d: DirData }) {
  const src = createMemo(() => readmeSource(props.d, props.d.allObjs, settingBool('readme_autorender')))
  // /p serves the text itself (no redirect to another origin); the listing's sign covers password-protected folders.
  const key = () => {
    const s = src()
    if (s?.kind !== 'file') return undefined
    const url = proxyUrl({ apiBase: appConfig.apiBase, userBasePath: me()?.base_path ?? '/' }, joinPath(props.d.path, s.obj.name), s.obj.sign)
    return `${url}\n${s.obj.size}\n${s.obj.modified}`
  }
  const [fetched] = createResource(key, fetchText)
  const text = () => {
    const s = src()
    return s?.kind === 'inline' ? s.text : (fetched() ?? '')
  }
  return (
    <Show when={src()}>
      <section class="rm-box rm" classList={{ collapsed: prefs.readmeCollapsed }}>
        <button
          type="button"
          class="rm-bar"
          aria-expanded={!prefs.readmeCollapsed}
          aria-label={t('readme.toggle')}
          onClick={() => setPref('readmeCollapsed', !prefs.readmeCollapsed)}
        >
          <Icon name={prefs.readmeCollapsed ? 'chevron-right' : 'chevron-down'} />
          {t('readme.title')}
        </button>
        <Show when={!prefs.readmeCollapsed}>
          <Show when={!fetched.error} fallback={<div class="rm-fail">{t('readme.failed')}</div>}>
            <Show when={text()}>
              <div class="rm-body">
                <Markdown source={text()} />
              </div>
            </Show>
          </Show>
        </Show>
      </section>
    </Show>
  )
}
