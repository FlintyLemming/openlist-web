import { ErrorBoundary, lazy, onCleanup, onMount, Suspense, type ParentProps } from 'solid-js'
import { t } from '~/i18n'
import type { ViewerProps } from '~/pages/viewer/Viewer'
import { Button } from '~/ui/Button'
import { Spinner } from '~/ui/Feedback'
import { Icon } from '~/ui/Icon'
import { fenceTaps } from '~/ui/tapfence'

// The viewer and its views are separate chunks: none of their code is in the initial bundle.
const Viewer = lazy(() => import('~/pages/viewer/Viewer').then((m) => ({ default: m.Viewer })))

/**
 * The viewer's frame on its own: at once while the viewer's code loads, and in its place if that fails. It closes with
 * Esc or its ×, like the viewer.
 */
function Shade(p: ParentProps<{ onClose: (byKey: boolean) => void }>) {
  let el!: HTMLDivElement
  // The list underneath must not keep the keys (Delete, Enter) while the cover is up.
  onMount(() => el.focus({ preventScroll: true }))
  return (
    <div
      ref={el}
      class="vw"
      role="dialog"
      aria-modal="true"
      aria-label={t('viewer.title')}
      tabindex="-1"
      onKeyDown={(e) => e.key === 'Escape' && p.onClose(true)}
    >
      <div class="vw-bar">
        <div class="vw-title" />
        <button type="button" class="vw-btn ico vw-x" title={t('common.close')} aria-label={t('common.close')} onClick={() => p.onClose(false)}>
          <Icon name="close" size={16} />
        </button>
      </div>
      <div class="vw-stage">{p.children}</div>
    </div>
  )
}

/** Why the viewer's code may not load (a dropped connection, a deploy that replaced it): the error itself goes to the console. */
function hintFor(err: unknown): string {
  console.error(err)
  return t('viewer.failed_hint')
}

/** The full-window viewer over the file list (spec §9.1), loaded on first use. */
export function ViewerLayer(props: ViewerProps) {
  // A double tap's second tap would land on the viewer's controls as it opens (its ‹ ›), or on the page as it closes (the
  // avatar sits under its ×).
  onMount(fenceTaps)
  onCleanup(fenceTaps)
  return (
    <ErrorBoundary
      fallback={(err) => (
        <Shade onClose={props.onClose}>
          <div class="vw-card" role="alert">
            <div class="vw-card-title">{t('viewer.view_failed')}</div>
            <div class="vw-card-hint">{hintFor(err)}</div>
            <div class="vw-card-acts">
              <Button variant="primary" onClick={() => props.onClose(false)}>{t('common.close')}</Button>
            </div>
          </div>
        </Shade>
      )}
    >
      <Suspense
        fallback={
          <Shade onClose={props.onClose}>
            <div class="vw-wait">
              <Spinner />
            </div>
          </Shade>
        }
      >
        <Viewer {...props} />
      </Suspense>
    </ErrorBoundary>
  )
}
