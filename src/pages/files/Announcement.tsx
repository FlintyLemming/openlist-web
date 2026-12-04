import { createEffect, createSignal, on, onCleanup, onMount, Show } from 'solid-js'
import { t } from '~/i18n'
import { announcementKey } from '~/lib/search'
import { readJSON, writeJSON } from '~/lib/storage'
import { setting } from '~/state/session'
import { narrow } from '~/state/viewport'
import { IconButton } from '~/ui/Button'
import { InfoBar } from '~/ui/Feedback'
import { Markdown } from '~/ui/Markdown'

const KEY = 'olw.announcement.dismissed'

/**
 * Site announcement above the file page; closing it is remembered for that exact text. On a phone it shows its first two
 * lines, so the list keeps the screen: a chevron beside × shows the rest (only when there is more).
 */
export function Announcement() {
  const [dismissed, setDismissed] = createSignal(readJSON<string>(KEY, ''))
  const [open, setOpen] = createSignal(false)
  const [more, setMore] = createSignal(false)
  const text = () => setting('announcement').trim()
  return (
    <Show when={text() && announcementKey(text()) !== dismissed()}>
      <InfoBar
        onClose={() => {
          writeJSON(KEY, announcementKey(text()))
          setDismissed(announcementKey(text()))
        }}
        actions={
          <Show when={narrow() && (more() || open())}>
            <IconButton
              icon={open() ? 'chevron-up' : 'chevron-down'}
              label={t('files.ann_toggle')}
              variant="ghost"
              aria-expanded={open()}
              onClick={() => setOpen(!open())}
            />
          </Show>
        }
      >
        <Clipped clip={narrow() && !open()} text={text()} onMore={setMore} onFocusIn={() => setOpen(true)} />
      </InfoBar>
    </Show>
  )
}

/** The announcement's text, cut to two lines while `clip`; tells whether that hides any of it. */
function Clipped(props: { clip: boolean; text: string; onMore: (v: boolean) => void; onFocusIn: () => void }) {
  let box!: HTMLDivElement
  const measure = () => props.onMore(box.scrollHeight > box.clientHeight + 1)
  onMount(() => {
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    onCleanup(() => ro.disconnect())
  })
  createEffect(on(() => [props.clip, props.text], () => queueMicrotask(measure)))
  return (
    // A link Tab reaches in the hidden lines brings them into view.
    <div ref={box} class="ann" classList={{ clip: props.clip }} onFocusIn={() => props.clip && props.onFocusIn()}>
      <Markdown source={props.text} />
    </div>
  )
}
