import './styles/tokens.css'
import './styles/base.css'
import './styles/components.css'
import './styles/feedback.css'
import './styles/overlay.css'
import './styles/shell.css'
import './styles/auth.css'
import './styles/filepage.css'
import './styles/files.css'
import './styles/search.css'
import './styles/readme.css'
import './styles/ops.css'
import './styles/upload.css'
import './styles/viewer.css'
import './styles/viewer-office.css'
import './styles/viewer-media.css'
import './styles/viewer-archive.css'
import './styles/transfer.css'
import './styles/transfer-forms.css'
import './styles/share.css'
import './styles/manage.css'
import './styles/manage-forms.css'
import './styles/touch.css'
import './styles/mobile.css' // last: its narrow-screen rules override the ones above
import { render } from 'solid-js/web'
import { appConfig } from '~/config'
import { initI18n } from '~/i18n'
import { App } from '~/App'
import { setBootInfo } from '~/shell/bootstate'
import { initRouter, route } from '~/state/router'
import { boot } from '~/state/session'
import { initTheme } from '~/state/theme'
import { initViewport, trackAppHeight } from '~/state/viewport'
import { installTapFence } from '~/ui/tapfence'
import { prepareToasts } from '~/ui/Toast'

// Not top-level await: Rolldown turns off its chunk merging for a graph with TLA, and modules shared with lazy chunks
// (the viewer) would then split the initial bundle into many small files.
async function start(): Promise<void> {
  initTheme()
  initViewport()
  trackAppHeight()
  installTapFence()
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
    prepareToasts()
  }
}

void start()
