import { createEffect, createSignal, on, Show } from 'solid-js'
import { t } from '~/i18n'
import { prefs, setPref } from '~/state/prefs'
import { narrow } from '~/state/viewport'
import { Drawer } from '~/ui/Drawer'
import { FolderTree } from '~/ui/FolderTree'

const MIN_TREE = 160
const MAX_TREE = 400

type Props = { current: string; onSelect: (path: string) => void; drawer: boolean; onDrawer: (open: boolean) => void }

/** The folder tree: a resizable side panel on wide screens (spec §8.2), a drawer opened from the address row on phones (§15). */
export function TreePane(props: Props) {
  const [dragW, setDragW] = createSignal<number | null>(null)
  const treeW = () => dragW() ?? prefs.treeWidth
  // Any navigation closes the drawer (the phone's own back gesture too); so does widening the window past the breakpoint.
  createEffect(on(() => props.current, () => props.onDrawer(false), { defer: true }))
  createEffect(on(narrow, (n) => !n && props.onDrawer(false), { defer: true }))

  const startDrag = (e: PointerEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = prefs.treeWidth
    const clamp = (x: number) => Math.min(MAX_TREE, Math.max(MIN_TREE, startW + x - startX))
    const move = (ev: PointerEvent) => setDragW(clamp(ev.clientX))
    const done = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', done)
      setPref('treeWidth', clamp(ev.clientX))
      setDragW(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', done)
  }

  const onKeyResize = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    setPref('treeWidth', Math.min(MAX_TREE, Math.max(MIN_TREE, prefs.treeWidth + (e.key === 'ArrowRight' ? 16 : -16))))
  }

  return (
    <>
      <Show when={!narrow() && !prefs.treeCollapsed}>
        <aside class="side" style={{ width: `${treeW()}px` }}>
          <FolderTree current={props.current} onSelect={(p) => props.onSelect(p)} />
        </aside>
        <div
          class="fp-split"
          role="separator"
          aria-orientation="vertical"
          aria-label={t('files.tree_resize')}
          aria-valuemin={MIN_TREE}
          aria-valuemax={MAX_TREE}
          aria-valuenow={treeW()}
          tabindex="0"
          onPointerDown={startDrag}
          onKeyDown={onKeyResize}
        />
      </Show>
      <Show when={narrow() && props.drawer}>
        <Drawer label={t('files.tree')} onClose={() => props.onDrawer(false)}>
          <FolderTree
            current={props.current}
            onSelect={(p) => {
              // Closed first: the focus is back on the menu button before the page moves on.
              props.onDrawer(false)
              props.onSelect(p)
            }}
          />
        </Drawer>
      </Show>
    </>
  )
}
