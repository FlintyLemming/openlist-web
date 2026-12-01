import { createSignal, onCleanup, Show } from 'solid-js'
import { t } from '~/i18n'
import { fileKind } from '~/lib/filetype'
import { formatClock } from '~/lib/format'
import { createResumeStore } from '~/lib/resume'
import { settingBool } from '~/state/session'
import { Button } from '~/ui/Button'
import { Select } from '~/ui/Field'
import { FileIcon } from '~/ui/FileIcon'
import type { ViewCtx } from './context'
import { autoplay, cannotPlay, releaseMedia } from './media'
import { Notice, ToolButton, Tools } from './parts'
import { openPlayersMenu, PlayerLinks } from './players'
import { createSubtitles } from './subs'

/** How often the position is written down while playing, and how long the "resumed" note stays. */
export const SAVE_MS = 5000
export const NOTE_MS = 8000

function resumeStore() {
  try {
    return createResumeStore(localStorage)
  } catch {
    return null // storage blocked: no resuming, everything else works
  }
}

/**
 * A video in the browser's own player (spec §9.2, §9.3): the storage link as `src`, subtitles as a `<track>`, the
 * position written to `olw.resume` every 5 s, on pause, at the end and on close and picked up again on the next
 * open, and, when the browser cannot decode the file, a panel with other players instead.
 */
export function VideoView(props: { ctx: ViewCtx }) {
  const ctx = props.ctx
  const store = resumeStore()
  const subs = createSubtitles(ctx)
  let video: HTMLVideoElement | undefined
  let ready = false // metadata is in and the jump to the saved position is done: only then is a position worth saving
  let gone = false // the view is being torn down: unloading the media fires events that must not touch the record
  let saver: ReturnType<typeof setInterval> | undefined
  let noteTimer: ReturnType<typeof setTimeout> | undefined
  const [failed, setFailed] = createSignal(false)
  const [resumedAt, setResumedAt] = createSignal<number | null>(null)

  const save = () => {
    if (ready && !gone && video) store?.set(ctx.path, video.currentTime, video.duration)
  }
  const stopSaving = () => {
    clearInterval(saver)
    saver = undefined
  }
  const loaded = (v: HTMLVideoElement) => {
    if (ready || gone) return
    const at = store?.get(ctx.path) ?? null
    if (at !== null && at <= v.duration * 0.95) {
      v.currentTime = at
      setResumedAt(at)
      noteTimer = setTimeout(() => setResumedAt(null), NOTE_MS)
    }
    ready = true
    if (settingBool('video_autoplay')) autoplay(v)
  }
  const restart = () => {
    if (video) video.currentTime = 0
    setResumedAt(null)
  }
  const fail = (v: HTMLVideoElement) => {
    if (gone || !cannotPlay(v)) return
    stopSaving()
    releaseMedia(v)
    setFailed(true)
  }
  // A reload or closed tab never runs the view's cleanup: the last tick could be 5 s old.
  window.addEventListener('pagehide', save)
  onCleanup(() => {
    window.removeEventListener('pagehide', save)
    save()
    gone = true
    stopSaving()
    clearTimeout(noteTimer)
    releaseMedia(video)
  })

  return (
    <>
      <Tools at={ctx.tools}>
        <Show when={!failed() && subs.files.length}>
          <span title={t('viewer.subtitles')}>
            <Select aria-label={t('viewer.subtitles')} value={subs.pick()} options={subs.options()} onChange={subs.setPick} />
          </span>
        </Show>
        <ToolButton
          icon="external"
          label={t('viewer.players')}
          text
          menu
          onClick={(e) => openPlayersMenu(e, ctx, () => video?.pause())}
        />
      </Tools>
      <Show
        when={!failed()}
        fallback={
          <Notice icon={<FileIcon kind={fileKind(ctx.data)} size={48} />} title={t('viewer.cant_play')} hint={t('viewer.cant_play_hint')}>
            <PlayerLinks ctx={ctx} />
            <Button icon="link" onClick={() => ctx.copyLink()}>{t('act.copyLink')}</Button>
            <Button variant="primary" icon="download" onClick={() => ctx.download()}>{t('act.download')}</Button>
          </Notice>
        }
      >
        <div class="vw-media">
          <video
            ref={video}
            class="vw-video"
            controls
            playsinline
            preload="metadata"
            src={ctx.data.raw_url || ctx.link}
            onLoadedMetadata={(e) => loaded(e.currentTarget)}
            onPlay={() => {
              stopSaving()
              saver = setInterval(save, SAVE_MS)
            }}
            onPause={() => {
              stopSaving()
              save()
            }}
            onEnded={() => {
              stopSaving()
              if (ready && !gone && video) store?.set(ctx.path, video.duration, video.duration) // watched to the end: forget it
            }}
            onError={(e) => fail(e.currentTarget)}
          >
            <Show when={subs.url()} keyed>
              {(u) => <track kind="subtitles" src={u} label={subs.pick()} default />}
            </Show>
          </video>
          <Show when={resumedAt()}>
            {(at) => (
              <div class="vw-note" role="status">
                <span>{t('viewer.resumed', { time: formatClock(at()) })}</span>
                <button type="button" onClick={restart}>{t('viewer.restart')}</button>
              </div>
            )}
          </Show>
        </div>
      </Show>
    </>
  )
}
