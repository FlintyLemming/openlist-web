import { createSignal, onCleanup, onMount, Show } from 'solid-js'
import { t } from '~/i18n'
import { basename } from '~/lib/path'
import { prefs } from '~/state/prefs'
import { uploadQueue } from '~/state/uploads'
import { Icon } from '~/ui/Icon'
import { toast } from '~/ui/Toast'
import { actionById } from '../actions'
import { buildCtx } from '../menus'
import { filesFromDrop } from './pick'

const carriesFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')

/**
 * Files or folders dragged onto the file page upload to the folder on screen (spec §8.9). Only where uploading is
 * allowed: not over search results nor in a folder the user cannot write to. Elsewhere a drop does nothing (rather than
 * the browser opening the file in place of the app).
 */
export function DropZone() {
  const [over, setOver] = createSignal(false)
  const [target, setTarget] = createSignal('/')
  let depth = 0 // dragenter / dragleave pairs: moving between elements must not flicker the layer

  const allowed = () => actionById('upload').when(buildCtx(undefined, 'blank'))

  onMount(() => {
    const enter = (e: DragEvent) => {
      if (document.querySelector('.scrim') || !carriesFiles(e)) return
      e.preventDefault()
      depth++
      if (depth === 1 && allowed()) {
        setTarget(buildCtx(undefined, 'blank').dir)
        setOver(true)
      }
    }
    const overIt = (e: DragEvent) => {
      if (!carriesFiles(e)) return
      e.preventDefault()
      e.dataTransfer!.dropEffect = over() ? 'copy' : 'none'
    }
    const leave = (e: DragEvent) => {
      if (!carriesFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setOver(false)
    }
    const drop = (e: DragEvent) => {
      if (document.querySelector('.scrim') || !carriesFiles(e)) return
      e.preventDefault()
      depth = 0
      setOver(false)
      const c = buildCtx(undefined, 'blank')
      if (!e.dataTransfer || !actionById('upload').when(c)) return
      const o = { overwrite: prefs.uploadOverwrite, asTask: prefs.uploadAsTask }
      filesFromDrop(e.dataTransfer.items).then(
        (files) => {
          if (files.length) uploadQueue.enqueue(files, c.dir, o)
        },
        () => toast.error(t('upload.read_failed')),
      )
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragover', overIt)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    onCleanup(() => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragover', overIt)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    })
  })

  return (
    <Show when={over()}>
      <div class="drop-layer" aria-hidden="true">
        <div class="drop-box">
          <Icon name="upload" size={32} />
          <span>{t('upload.drop_to', { dir: basename(target()) || t('files.root') })}</span>
        </div>
      </div>
    </Show>
  )
}
