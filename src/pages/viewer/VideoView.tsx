import { createEffect, createSignal, on, onCleanup, Show } from 'solid-js'
import type Hls from 'hls.js'
import type Mpegts from 'mpegts.js'
import { t } from '~/i18n'
import { fileKind } from '~/lib/filetype'
import { formatClock } from '~/lib/format'
import { createResumeStore } from '~/lib/resume'
import { settingBool } from '~/state/session'
import { narrow } from '~/state/viewport'
import { Button } from '~/ui/Button'
import { Select } from '~/ui/Field'
import { FileIcon } from '~/ui/FileIcon'
import type { ViewCtx } from './context'
import { autoplay, cannotPlay, releaseMedia, remuxType } from './media'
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

function resumeKeyOf(ctx: ViewCtx): string {
  if (!ctx.inArchive) return ctx.path
  try {
    return `archive:${new URL(ctx.link, location.origin).pathname}#${ctx.path}`
  } catch {
    return `archive:${ctx.path}`
  }
}

export function VideoView(props: { ctx: ViewCtx; hlsUrl?: string; onRetry?: () => void }) {
  const ctx = props.ctx
  const store = ctx.noSeek ? null : resumeStore()
  const resumeKey = resumeKeyOf(ctx)
  const subs = createSubtitles(ctx)
  const remux = remuxType(ctx.data.name)
  /** The `<video>` loads the file by itself; otherwise hls.js or mpegts.js feeds it through Media Source. */
  const direct = () => !props.hlsUrl && !remux
  let video: HTMLVideoElement | undefined
  let ready = false // metadata is in and the jump to the saved position is done: only then is a position worth saving
  let gone = false // the view is being torn down: unloading the media fires events that must not touch the record
  let saver: ReturnType<typeof setInterval> | undefined
  let noteTimer: ReturnType<typeof setTimeout> | undefined
  const [failed, setFailed] = createSignal(false)
  const [resumedAt, setResumedAt] = createSignal<number | null>(null)

  const save = () => {
    if (ready && !gone && video) store?.set(resumeKey, video.currentTime, video.duration)
  }
  const stopSaving = () => {
    clearInterval(saver)
    saver = undefined
  }
  let pending: { time: number; playing: boolean } | undefined
  const loaded = (v: HTMLVideoElement) => {
    if (ready || gone) return
    const previous = pending
    pending = undefined
    if (previous) {
      v.currentTime = Math.min(previous.time, v.duration)
    } else {
      const at = store?.get(resumeKey) ?? null
      if (at !== null && at <= v.duration * 0.95) {
        v.currentTime = at
        setResumedAt(at)
        noteTimer = setTimeout(() => setResumedAt(null), NOTE_MS)
      }
    }
    ready = true
    if (previous ? previous.playing : settingBool('video_autoplay')) autoplay(v)
  }
  const restart = () => {
    if (video) video.currentTime = 0
    setResumedAt(null)
  }
  const fail = (v: HTMLVideoElement) => {
    if (gone || (!props.hlsUrl && !cannotPlay(v))) return
    save()
    stopSaving()
    setFailed(true)
    releaseMedia(v)
  }
  createEffect(on(() => props.hlsUrl, () => setFailed(false), { defer: true }))
  createEffect(() => {
    const url = props.hlsUrl
    const type = url ? null : remux
    if ((!url && !type) || failed()) return
    const v = video!
    let cancelled = false
    let hls: Hls | undefined
    let ts: Mpegts.Player | undefined
    onCleanup(() => {
      cancelled = true
      if (ready) pending = { time: v.currentTime, playing: !v.paused }
      save()
      ready = false
      stopSaving()
      hls?.destroy()
      ts?.destroy()
      releaseMedia(v)
    })
    const broken = () => {
      if (!cancelled) setFailed(true)
    }
    if (type) {
      void import('mpegts.js').then(({ default: mpegts }) => {
        if (cancelled) return
        if (!mpegts.isSupported()) return broken()
        mpegts.LoggingControl.applyConfig({ enableVerbose: false, enableDebug: false, enableInfo: false })
        ts = mpegts.createPlayer({ type, url: ctx.data.raw_url || ctx.link })
        ts.on(mpegts.Events.ERROR, broken)
        ts.attachMediaElement(v)
        ts.load()
      }).catch(broken)
      return
    }
    if (v.canPlayType('application/vnd.apple.mpegurl')) {
      v.src = url!
      return
    }
    void import('hls.js').then(({ default: Hls }) => {
      if (cancelled) return
      if (!Hls.isSupported()) return broken()
      hls = new Hls()
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) broken()
      })
      hls.loadSource(url!)
      hls.attachMedia(v)
    }).catch(broken)
  })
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

  // A phone's bar keeps its room for the name: the subtitle choice moves into ⋯, as the text viewer's encoding does.
  ctx.setMore?.(() =>
    narrow() && !failed() && subs.files.length
      ? subs.options().map((o) => ({ id: `sub-${o.value}`, label: o.label, checked: subs.pick() === o.value, radio: true, onSelect: () => subs.setPick(o.value) }))
      : [],
  )
  onCleanup(() => ctx.setMore?.(null))

  return (
    <>
      <Tools at={ctx.tools}>
        <Show when={!failed() && subs.files.length && !narrow()}>
          <span title={t('viewer.subtitles')}>
            <Select aria-label={t('viewer.subtitles')} value={subs.pick()} options={subs.options()} onChange={subs.setPick} />
          </span>
        </Show>
        <Show when={!ctx.archivePass}>
          <ToolButton
            icon="external"
            label={t('viewer.players')}
            text
            menu
            onClick={(e) => openPlayersMenu(e, ctx, () => video?.pause())}
          />
        </Show>
      </Tools>
      <Show
        when={!failed()}
        fallback={
          <Notice icon={<FileIcon kind={fileKind(ctx.data)} size={48} />} title={t(props.hlsUrl ? 'viewer.aliyun_failed' : 'viewer.cant_play')} hint={t(props.hlsUrl ? 'viewer.aliyun_hint' : 'viewer.cant_play_hint')}>
            <Show when={props.hlsUrl}>
              <Button onClick={() => { setFailed(false); props.onRetry?.() }}>{t('common.retry')}</Button>
            </Show>
            <Show when={!ctx.archivePass}>
              <PlayerLinks ctx={ctx} />
              <Button icon="link" onClick={() => ctx.copyLink()}>{t('act.copyLink')}</Button>
            </Show>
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
            src={direct() ? ctx.data.raw_url || ctx.link : undefined}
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
              if (ready && !gone && video) store?.set(resumeKey, video.duration, video.duration) // watched to the end: forget it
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
          <Show when={ctx.noSeek && ctx.noSeekHint && !resumedAt()}>
            <div class="vw-note" role="status">
              <span>{ctx.noSeekHint}</span>
            </div>
          </Show>
        </div>
      </Show>
    </>
  )
}
