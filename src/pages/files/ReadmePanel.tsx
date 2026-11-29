import { createMemo, createResource, Show } from 'solid-js'
import { appConfig } from '~/config'
import { t } from '~/i18n'
import { directUrl } from '~/lib/links'
import { joinPath } from '~/lib/path'
import type { DirData } from '~/state/files'
import { prefs, setPref } from '~/state/prefs'
import { me, settingBool } from '~/state/session'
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

async function fetchText(url: string): Promise<string> {
  try {
    const r = await fetch(url)
    return r.ok ? await r.text() : ''
  } catch {
    return ''
  }
}

/** The folder's readme below the list; collapsible, and the choice is remembered. */
export function ReadmeBlock(props: { d: DirData }) {
  const src = createMemo(() => readmeSource(props.d, props.d.allObjs, settingBool('readme_autorender')))
  // The listing carries a sign for files in password-protected folders, so a plain fetch of the file works.
  const url = () => {
    const s = src()
    if (s?.kind !== 'file') return undefined
    return directUrl({ apiBase: appConfig.apiBase, userBasePath: me()?.base_path ?? '/' }, joinPath(props.d.path, s.obj.name), s.obj.sign)
  }
  const [fetched] = createResource(url, fetchText)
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
        <Show when={!prefs.readmeCollapsed && text()}>
          <div class="rm-body">
            <Markdown source={text()} />
          </div>
        </Show>
      </section>
    </Show>
  )
}
