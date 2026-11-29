import { createMemo, createSignal, type JSX } from 'solid-js'
import type { Obj } from '~/api/types'
import { pointerAction, type Sel, type SelAction } from '~/lib/selection'
import type { KeyView } from './keyboard'

/** What FileTable and FileGrid take: the listing in display order plus selection plumbing. */
export interface FileViewProps {
  objs: readonly Obj[]
  sel: Sel
  dispatch: (a: SelAction) => void
  hrefOf: (o: Obj) => string
  onOpen: (o: Obj) => void
  /** Right click on an item, or on the empty area (`null`). The view has already kept the browser menu away. */
  onContextMenu?: (e: MouseEvent, o: Obj | null) => void
  /** Keys pressed while the list itself has focus. */
  onKeyDown?: (e: KeyboardEvent) => void
  /** Reports whether the end of the list is within 5 rows of the viewport (auto load more). */
  onNearEnd?: (near: boolean) => void
  /** Rendered above the column header (the folder's header text). */
  before?: JSX.Element
  after?: JSX.Element
  /** Search results: adds a 位置 column (the folder of each hit; `go` opens it) and shows names without their folder. */
  where?: { of: (o: Obj) => string; go: (folder: string) => void }
  ref?: (api: FileViewApi) => void
}

export interface FileViewApi {
  /** Scrolls the item into view. */
  reveal(name: string): void
  /** Items per grid row and per PageUp/PageDown, for `fileKeymap`. */
  metrics(): KeyView
  /** Focuses the list; `keyboard` shows the cursor ring as after a key press. */
  focus(keyboard?: boolean): void
}

/** Clicks on these never clear the selection. */
const KEEP = 'button, a, input, [role="columnheader"]'
/** Held for Shift/Ctrl/⌘ clicks; they do not switch to keyboard mode on their own. */
const MODIFIERS = new Set(['Shift', 'Control', 'Meta', 'Alt', 'AltGraph', 'CapsLock'])

/** Pointer, focus and keyboard behaviour shared by the table and the grid. `item` is the item element selector. */
export function createViewEvents(props: FileViewProps, root: () => HTMLElement, item: string) {
  // Keyboard mode shows the cursor ring; a mouse press hides it again (the mockup shows none after clicks).
  // Tracked by hand: browsers treat our scripted focus on mouse down as :focus-visible.
  const [kbd, setKbd] = createSignal(false)
  let scripted = false
  const index = createMemo(() => new Map(props.objs.map((o, i) => [o.name, i])))
  const indexOf = (name: string | null) => (name === null ? -1 : (index().get(name) ?? -1))
  const focus = (keyboard = false) => {
    scripted = true
    root().focus({ preventScroll: true })
    scripted = false
    setKbd(keyboard)
  }
  const focusVisible = () => {
    try {
      return root().matches(':focus-visible')
    } catch {
      return false
    }
  }

  const rootEvents = {
    onKeyDown(e: KeyboardEvent) {
      if (e.target !== e.currentTarget) return // header buttons handle their own keys
      if (!MODIFIERS.has(e.key)) setKbd(true)
      props.onKeyDown?.(e)
    },
    onFocus() {
      if (!scripted && focusVisible()) setKbd(true) // tabbed in
    },
    onMouseDown() {
      setKbd(false)
    },
    onClick(e: MouseEvent) {
      if (!(e.target as Element).closest(`${item}, ${KEEP}`)) props.dispatch({ t: 'clear' })
    },
    onContextMenu(e: MouseEvent) {
      const t = e.target as Element
      if (t.closest('[role="columnheader"], .ft-head') || !props.onContextMenu) return // the header has its own menu
      if (!t.closest(item)) {
        e.preventDefault()
        props.onContextMenu(e, null)
      }
    },
  }

  const itemEvents = (o: () => Obj) => ({
    onMouseDown(e: MouseEvent) {
      if (e.button === 1) return // middle click opens the link in a new tab
      // Focus stays on the list: a focused link inside a recycled row would vanish on scroll.
      e.preventDefault()
      focus()
    },
    onClick(e: MouseEvent) {
      e.preventDefault() // the name is a real link; a left click selects instead of navigating
      props.dispatch(pointerAction(e, o().name))
    },
    onDblClick() {
      props.onOpen(o())
    },
    onContextMenu(e: MouseEvent) {
      if (!props.onContextMenu) return
      e.preventDefault()
      e.stopPropagation()
      focus() // keyboard keys (Delete, F2, ...) keep working on the list after the menu closes
      props.onContextMenu(e, o())
    },
  })

  const checkEvents = (o: () => Obj) => ({
    onClick(e: MouseEvent & { currentTarget: HTMLInputElement }) {
      e.stopPropagation()
      props.dispatch({ t: 'toggle', name: o().name })
      e.currentTarget.checked = props.sel.selected.has(o().name)
    },
    onDblClick(e: MouseEvent) {
      e.stopPropagation()
    },
  })

  return { kbd, indexOf, focus, rootEvents, itemEvents, checkEvents }
}

/** Calls `cb` as `target` enters or leaves the band `margin` px below `root`'s viewport; stopping reports false. */
export function observeNearEnd(root: Element, target: Element, margin: number, cb: (near: boolean) => void): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {}
  const io = new IntersectionObserver((es) => cb(es.some((e) => e.isIntersecting)), { root, rootMargin: `0px 0px ${margin}px 0px` })
  io.observe(target)
  return () => {
    io.disconnect()
    cb(false) // a list that is gone (or re-observed) must not keep loading pages for the next folder
  }
}
