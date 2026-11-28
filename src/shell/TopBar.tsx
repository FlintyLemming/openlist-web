import { For, Show, type JSX } from 'solid-js'
import { appConfig } from '~/config'
import { hrefFor, navigate } from '~/state/router'
import { setting } from '~/state/session'
import { Badge } from '~/ui/Feedback'

export interface TopBarItem {
  id: 'files' | 'transfer' | 'manage'
  label: string
  href: string
  badge?: number
}

export function TopBar(props: { items: TopBarItem[]; active: TopBarItem['id'] | ''; children?: JSX.Element }) {
  const onClick = (e: MouseEvent, href: string) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    navigate(href)
  }
  return (
    <header class="topbar">
      <div class="topbar-logo">
        <b aria-hidden="true">O</b>
        <span>{setting('site_title') || 'OpenList'}</span>
      </div>
      <nav class="topbar-nav">
        <For each={props.items}>
          {(it) => (
            <a
              class="topbar-tab"
              classList={{ on: it.id === props.active }}
              href={hrefFor(appConfig.basePath, it.href)}
              aria-current={it.id === props.active ? 'page' : undefined}
              onClick={(e) => onClick(e, it.href)}
            >
              {it.label}
              <Show when={it.badge}>
                <Badge n={it.badge!} />
              </Show>
            </a>
          )}
        </For>
      </nav>
      <div class="topbar-sp" />
      {props.children}
    </header>
  )
}
