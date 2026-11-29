import './styles/tokens.css'
import './styles/base.css'
import './styles/components.css'
import './styles/overlay.css'
import './styles/shell.css'
import './styles/files.css'
import './styles/ops.css'
import './styles/upload.css'
import { render } from 'solid-js/web'
import { appConfig } from '~/config'
import { initI18n } from '~/i18n'
import { App } from '~/App'
import { setBootInfo } from '~/shell/bootstate'
import { initRouter, route } from '~/state/router'
import { boot } from '~/state/session'
import { initTheme } from '~/state/theme'

initTheme()
await initI18n()
initRouter(appConfig.basePath)

const root = document.getElementById('root')!

// import.meta.env.DEV is false in production builds, so the gallery chunk is never emitted there.
if (import.meta.env.DEV && route().name === 'dev') {
  const { UiGallery } = await import('./pages/dev/UiGallery')
  render(() => <UiGallery />, root)
} else {
  setBootInfo(await boot())
  render(() => <App />, root)
}
