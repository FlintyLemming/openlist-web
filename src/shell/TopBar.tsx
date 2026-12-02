import { For, Show, type JSX } from 'solid-js'
import { appConfig } from '~/config'
import { hrefFor, navigateGuarded } from '~/state/router'
import { setting } from '~/state/session'
import { Badge } from '~/ui/Feedback'
import { Icon, type IconName } from '~/ui/Icon'
import { BrandLogo } from './BrandLogo'

export interface TopBarItem {
  id: 'files' | 'transfer' | 'manage'
  label: string
  /** Shown instead of the label on narrow screens (spec §15). */
  icon: IconName
  href: string
  badge?: number
}

export function TopBar(props: { items: TopBarItem[]; active: TopBarItem['id'] | ''; children?: JSX.Element }) {
  const onClick = (e: MouseEvent, href: string) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    void navigateGuarded(href)
  }
  return (
    <header class="topbar">
      <div class="topbar-logo">
        <BrandLogo />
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
              <span class="topbar-ico" aria-hidden="true">
                <Icon name={it.icon} size={18} />
              </span>
              <span class="topbar-tab-label">{it.label}</span>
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
