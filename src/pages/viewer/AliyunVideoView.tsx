import { batch, createMemo, createSignal, onCleanup, onMount, Show } from 'solid-js'
import type { VideoTranscode } from '~/api/types'
import { t } from '~/i18n'
import { Select } from '~/ui/Field'
import type { ViewCtx } from './context'
import { Tools, Wait } from './parts'
import { VideoView } from './VideoView'

export const REFRESH_MS = 14 * 60 * 1000

export function AliyunVideoView(props: { ctx: ViewCtx }) {
  const [tracks, setTracks] = createSignal<VideoTranscode[]>([])
  const [quality, setQuality] = createSignal('')
  const [error, setError] = createSignal('')
  const selected = createMemo(() => tracks().find((track) => track.template_id === quality()))
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setInterval> | undefined

  const load = async () => {
    controller?.abort()
    const ctrl = controller = new AbortController()
    setError('')
    const resp = await props.ctx.videoPreview!(ctrl.signal)
    if (ctrl.signal.aborted) return
    if (resp.code !== 200) {
      setError(resp.message || t('viewer.aliyun_failed'))
      return
    }
    const list = resp.data?.video_preview_play_info?.live_transcoding_task_list?.filter((track) => track.url) ?? []
    if (!list.length) {
      setError(t('viewer.aliyun_empty'))
      return
    }
    batch(() => {
      if (!list.some((track) => track.template_id === quality())) setQuality(list[list.length - 1].template_id)
      setTracks(list)
    })
    timer ??= setInterval(() => void load(), REFRESH_MS)
  }
  onMount(() => void load())
  onCleanup(() => {
    controller?.abort()
    clearInterval(timer)
  })

  return (
    <>
      <Tools at={props.ctx.tools}>
        <Show when={tracks().length}>
          <Select aria-label={t('viewer.quality')} value={quality()} options={tracks().map((track) => ({ value: track.template_id, label: track.template_id }))} onChange={setQuality} />
        </Show>
      </Tools>
      <Show when={selected()} fallback={<Wait error={error()} retry={() => void load()} />}>
        <VideoView ctx={props.ctx} hlsUrl={selected()!.url} onRetry={() => void load()} />
        <Show when={error()}>
          <div class="vw-note" role="status">
            <span>{error()}</span>
            <button type="button" onClick={() => void load()}>{t('common.retry')}</button>
          </div>
        </Show>
      </Show>
    </>
  )
}
