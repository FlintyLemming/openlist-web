import { Show } from 'solid-js'
import { t } from '~/i18n'
import { Notice } from './parts'

/** A custom preview from the `iframe_previews` setting; `src` is the filled template (null when it is not a web page). */
export function IframeView(props: { src: string | null; title: string }) {
  return (
    <Show when={props.src} fallback={<Notice title={t('viewer.bad_frame')} />}>
      {(s) => (
        <div class="vw-panel">
          <iframe class="vw-frame" src={s()} title={props.title} allow="fullscreen" />
        </div>
      )}
    </Show>
  )
}
