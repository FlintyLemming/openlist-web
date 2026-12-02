import { appConfig } from '~/config'
import { hrefFor, navigate } from '~/state/router'
import { setting } from '~/state/session'
import { BrandLogo } from '~/shell/BrandLogo'
import { UserMenu } from '~/shell/UserMenu'

/** Simplified top bar for anonymous share browsing (spec §11.1): site title, share name, theme toggle & UserMenu. */
export function ShareTopBar(props: { title: string }) {
  const goHome = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    navigate('/')
  }
  return (
    <header class="topbar shp-top">
      <a class="topbar-logo shp-home" href={hrefFor(appConfig.basePath, '/')} onClick={goHome}>
        <BrandLogo />
        <span>{setting('site_title') || 'OpenList'}</span>
      </a>
      <span class="shp-sep" aria-hidden="true">/</span>
      <span class="shp-title" title={props.title}>{props.title}</span>
      <div class="topbar-sp" />
      <UserMenu />
    </header>
  )
}
