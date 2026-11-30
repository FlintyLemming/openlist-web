import { createEffect, createSignal, on, onCleanup } from 'solid-js'
import { t } from '~/i18n'
import { decodeBytes } from '~/lib/encoding'
import { joinPath } from '~/lib/path'
import { defaultSubtitle, subtitleCandidates, toVtt } from '~/lib/subtitle'
import { toast } from '~/ui/Toast'
import { fetchBytes, type ViewCtx } from './context'

/**
 * The subtitles of a video (spec §9.3): the files next to it, the one chosen, and a blob URL of the chosen one as
 * WebVTT. Bytes come through `/p` with the token like a text file's (never `/d`, which is another origin when the
 * storage redirects) and are decoded by `decodeBytes`, since subtitle files are often GB18030. Each URL made is
 * revoked when another subtitle is chosen and when the view goes away; a subtitle that arrives late makes none.
 */
export function createSubtitles(ctx: ViewCtx) {
  const files = subtitleCandidates(ctx.data.name, ctx.data.related ?? [])
  const [pick, setPick] = createSignal(defaultSubtitle(files, ctx.data.name)?.name ?? '')
  const [url, setUrl] = createSignal<string | null>(null)
  createEffect(
    on(pick, (name) => {
      setUrl(null)
      const file = files.find((f) => f.name === name)
      if (!file) return
      const ctrl = new AbortController()
      let made = ''
      onCleanup(() => {
        ctrl.abort()
        if (made) URL.revokeObjectURL(made)
      })
      fetchBytes(joinPath(ctx.folder, file.name), file.sign, ctrl.signal).then(
        (bytes) => {
          if (ctrl.signal.aborted) return
          const vtt = toVtt(file.name, decodeBytes(bytes).text)
          made = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }))
          setUrl(made)
        },
        () => !ctrl.signal.aborted && toast.error(t('viewer.sub_failed')),
      )
    }),
  )
  const stem = ctx.data.name.replace(/\.[^.]*$/, '')
  const label = (n: string) => t('viewer.sub_pick', { name: n.toLowerCase().startsWith(stem.toLowerCase()) ? n.slice(stem.length).replace(/^[\s._-]+/, '') || n : n })
  const options = () => [{ value: '', label: t('viewer.sub_off') }, ...files.map((f) => ({ value: f.name, label: label(f.name) }))]
  return { files, pick, setPick, url, options }
}
