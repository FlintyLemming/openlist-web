import { createSignal, Show } from 'solid-js'
import { announcementKey } from '~/lib/search'
import { readJSON, writeJSON } from '~/lib/storage'
import { setting } from '~/state/session'
import { InfoBar } from '~/ui/Feedback'
import { Markdown } from '~/ui/Markdown'

const KEY = 'olw.announcement.dismissed'

/** Site announcement above the file page; closing it is remembered for that exact text. */
export function Announcement() {
  const [dismissed, setDismissed] = createSignal(readJSON<string>(KEY, ''))
  const text = () => setting('announcement').trim()
  return (
    <Show when={text() && announcementKey(text()) !== dismissed()}>
      <InfoBar
        onClose={() => {
          writeJSON(KEY, announcementKey(text()))
          setDismissed(announcementKey(text()))
        }}
      >
        <Markdown source={text()} />
      </InfoBar>
    </Show>
  )
}
