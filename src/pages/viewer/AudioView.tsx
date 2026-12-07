import { createSignal, onCleanup, Show } from 'solid-js'
import { t } from '~/i18n'
import { readJSON, writeJSON } from '~/lib/storage'
import { setting, settingBool } from '~/state/session'
import { Checkbox } from '~/ui/Field'
import type { ViewCtx } from './context'
import { nextOfType } from './kind'
import { autoplay, cannotPlay, releaseMedia } from './media'
import { Unsupported } from './Unsupported'

export const AUDIO_NEXT_KEY = 'olw.audioNext'
const AUDIO = 3

/**
 * An audio file in the browser's own player (spec §9.2): the file name and the cover from `audio_cover`, and a
 * remembered 自动播放下一首 box: when ticked, the end of the track shows the next audio file of the folder and starts it,
 * whatever `audio_autoplay` says (the user asked for continuous play).
 */
export function AudioView(props: { ctx: ViewCtx }) {
  const ctx = props.ctx
  let audio: HTMLAudioElement | undefined
  let gone = false
  const [failed, setFailed] = createSignal(false)
  const [coverOk, setCoverOk] = createSignal(true)
  const [auto, setAuto] = createSignal(readJSON<boolean>(AUDIO_NEXT_KEY, false) === true)
  const start = settingBool('audio_autoplay') || ctx.autoplay
  const cover = () => (coverOk() ? setting('audio_cover') : '')
  onCleanup(() => {
    gone = true
    releaseMedia(audio)
  })

  const ended = () => {
    const next = auto() && !gone ? nextOfType(ctx.listing(), ctx.data.name, AUDIO) : null
    if (next) ctx.switchTo(next, true)
  }
  const toggle = (v: boolean) => {
    setAuto(v)
    writeJSON(AUDIO_NEXT_KEY, v)
  }

  return (
    <Show when={!failed()} fallback={<Unsupported ctx={ctx} title={t('viewer.cant_play')} />}>
      <div class="vw-audio">
        <Show when={cover()}>
          {(src) => <img class="vw-cover" src={src()} alt="" onError={() => setCoverOk(false)} />}
        </Show>
        <div class="vw-audio-name">{ctx.data.name}</div>
        <audio
          ref={audio}
          controls
          preload="metadata"
          src={ctx.data.raw_url || ctx.link}
          onLoadedMetadata={(e) => start && !gone && autoplay(e.currentTarget)}
          onEnded={ended}
          onError={(e) => {
            if (gone || !cannotPlay(e.currentTarget)) return
            releaseMedia(e.currentTarget)
            setFailed(true)
          }}
        />
        <Checkbox checked={auto()} onChange={toggle} label={t('viewer.auto_next')} />
        <Show when={ctx.noSeek && ctx.noSeekHint}>
          <div class="vw-audio-hint" role="status">{ctx.noSeekHint}</div>
        </Show>
      </div>
    </Show>
  )
}
