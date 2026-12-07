import { createEffect, createMemo, createRenderEffect, createSignal, type JSX } from 'solid-js'
import type { Obj } from '~/api/types'
import { t } from '~/i18n'
import { pointerAction, selSummary, type Sel, type SelAction } from '~/lib/selection'
import type { SortState } from '~/lib/sort'
import type { KeyView } from './keyboard'
import { createTouchPress, isTouchPointer, recordPointer, secondTap, setTouchSelecting, tapOpened, touchSelecting } from './touch'

/** What FileTable and FileGrid take: the listing in display order plus selection plumbing. */
export interface FileViewProps {
  objs: readonly Obj[]
  sel: Sel
  dispatch: (a: SelAction) => void
  hrefOf: (o: Obj) => string
  onOpen: (o: Obj) => void
  /**
   * Right click on an item, or on the empty area (`null`). The view has already kept the browser menu away. `at` is set
   * when the keyboard asked (the Menu key, Shift+F10): where the menu goes, by the row it is for.
   */
  onContextMenu?: (e: MouseEvent, o: Obj | null, at?: { x: number; y: number }) => void
  /** Keys pressed while the list itself has focus. */
  onKeyDown?: (e: KeyboardEvent) => void
  /** Reports whether the end of the list is within 5 rows of the viewport (auto load more). */
  onNearEnd?: (near: boolean) => void
  /** Rendered above the column header (the folder's header text). */
  before?: JSX.Element
  after?: JSX.Element
  /** Search results: adds a 位置 column (the folder of each hit; `go` opens it) and shows names without their folder. */
  where?: { of: (o: Obj) => string; go: (folder: string) => void }
  /** Page-local sort (share pages): used and updated instead of the global `prefs.sort`. */
  sort?: { state: SortState; set(s: SortState): void }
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
const KEEP = 'button, a, input, label, [role="columnheader"], .fg-bar'
/** Held for Shift/Ctrl/⌘ clicks; they do not switch to keyboard mode on their own. */
const MODIFIERS = new Set(['Shift', 'Control', 'Meta', 'Alt', 'AltGraph', 'CapsLock'])

/** Where a tap toggles instead of opening: the check box and the space around it. */
const CHECK_ZONE = '.ft-ck, .fg-ck'
/** The folder's header and readme, inside the list's scroll area: their text belongs to the browser (copy, its menu). */
const TEXT_BLOCK = '.rm-box'

/**
 * The page's text selection while it lies in the header or readme; a caret counts (a click there puts it there). The
 * list leaves copy and select-all to the browser then.
 */
export function readmeSelection(selector = TEXT_BLOCK): Selection | null {
  const s = typeof getSelection === 'function' ? getSelection() : null
  const n = s?.rangeCount ? s.anchorNode : null
  const el = n && (n instanceof Element ? n : n.parentElement)
  return el?.closest(selector) ? s : null
}

/**
 * Pointer, focus and keyboard behaviour shared by the table and the grid. `root` is the role=grid element (it takes the
 * focus and the keys); `item` is the item element selector. `gridEvents` go on the grid, `areaEvents` on the element
 * around the whole scroll area, whose folder header, readme and 加载更多 stay outside the grid (they are not rows).
 * Touch (spec §8.4): a tap opens, a long press enters multi-select, where taps toggle. Mouse and pen keep the desktop rules.
 */
export function createViewEvents(props: FileViewProps, root: () => HTMLElement, item: string) {
  // Keyboard mode shows the cursor ring; a mouse press hides it again (the mockup shows none after clicks).
  // Tracked by hand: browsers treat our scripted focus on mouse down as :focus-visible.
  const [kbd, setKbd] = createSignal(false)
  let scripted = false
  const order = createMemo(() => props.objs.map((o) => o.name))
  const index = createMemo(() => new Map(order().map((n, i) => [n, i])))
  const summary = createMemo(() => selSummary(props.sel.selected, order()))
  let master: HTMLInputElement | undefined
  let labelMaster = false
  const syncMaster = () => {
    const s = summary()
    const lbl = t(s.all ? 'act.deselectAll' : 'act.selectAll')
    if (!master) return
    master.checked = s.all
    master.indeterminate = s.some
    master.disabled = !s.total
    if (labelMaster) master.setAttribute('aria-label', lbl)
  }
  const masterRef = (label = false) => (el: HTMLInputElement) => {
    master = el
    labelMaster = label
    syncMaster()
  }
  createRenderEffect(syncMaster)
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

  // The last pointer pressed in the list decides for clicks that do not say (not every browser's click is a PointerEvent).
  let pointer = 'mouse'
  const touched = (e: MouseEvent) => {
    const p = (e as PointerEvent).pointerType
    return isTouchPointer(p || pointer)
  }
  /** The mode follows the selection: set after every change it makes, and off once nothing is selected. */
  const toggle = (name: string) => {
    props.dispatch({ t: 'toggle', name })
    setTouchSelecting(props.sel.selected.size > 0)
  }
  // Entering selects only the item held (a selection left from the viewer is not added to); inside the mode it toggles.
  const press = createTouchPress((name) => {
    if (touchSelecting() && props.sel.selected.size) return toggle(name)
    props.dispatch({ t: 'click', name })
    setTouchSelecting(props.sel.selected.size > 0)
  })
  createEffect(() => {
    if (props.sel.selected.size === 0) setTouchSelecting(false)
  })

  const gridEvents = {
    onKeyDown(e: KeyboardEvent) {
      if (e.target !== e.currentTarget) return // header buttons handle their own keys
      if (!MODIFIERS.has(e.key)) setKbd(true)
      props.onKeyDown?.(e)
    },
    onFocus() {
      if (!scripted && focusVisible()) setKbd(true) // tabbed in
    },
  }

  /** What the Menu key acts on: the selection (at the cursor when it is selected), else the cursor's item. */
  const keyTarget = (): string | null => {
    const s = props.sel
    if (s.selected.size) return s.cursor !== null && s.selected.has(s.cursor) ? s.cursor : (props.objs.find((o) => s.selected.has(o.name))?.name ?? null)
    return indexOf(s.cursor) >= 0 ? s.cursor : null
  }
  const keyMenu = (e: MouseEvent) => {
    e.preventDefault()
    const name = keyTarget()
    const o = name === null ? null : (props.objs[indexOf(name)] ?? null)
    const row = o && root().querySelector(`${item}.${name === props.sel.cursor ? 'cur' : 'sel'}`)
    const r = (row ?? root().closest('.vlist') ?? root()).getBoundingClientRect()
    props.onContextMenu!(e, o, row ? { x: r.left + Math.min(40, r.width / 2), y: r.bottom } : { x: r.left + 8, y: r.top + 8 })
  }

  // A press on blank space or on the readme's text focuses the area (it can take focus, Tab cannot); the grid gets it,
  // and with it the keys, once the press is over: moving focus during the press stops the browser selecting text.
  let pressing = false
  const pressOver = () => {
    pressing = false
    window.removeEventListener('pointerup', pressOver, true)
    window.removeEventListener('pointercancel', pressOver, true)
    if (document.activeElement === root().closest('.fv')) focus()
  }
  const areaEvents = {
    onFocus(e: FocusEvent) {
      if (e.target === e.currentTarget && !pressing) focus()
    },
    onPointerDown(e: PointerEvent) {
      pointer = e.pointerType || 'mouse'
      recordPointer(e)
      if (!isTouchPointer(pointer)) press.reset()
      if (!pressing) {
        pressing = true
        window.addEventListener('pointerup', pressOver, true)
        window.addEventListener('pointercancel', pressOver, true)
      }
    },
    onMouseDown() {
      setKbd(false)
    },
    onClick(e: MouseEvent) {
      if (!(e.target as Element).closest(`${item}, ${KEEP}`)) props.dispatch({ t: 'clear' })
    },
    onContextMenu(e: MouseEvent) {
      const t = e.target as Element
      if (t.closest('[role="columnheader"], .ft-head, .fg-bar') || !props.onContextMenu) return // the header has its own menu
      if (t.closest(TEXT_BLOCK)) return // Copy, Copy link address: the browser's menu
      // The Menu key or Shift+F10 on the focused list: the browser sends it to the grid itself (rows are not focused).
      if (t === root()) return keyMenu(e)
      if (!t.closest(item)) {
        e.preventDefault()
        props.onContextMenu(e, null)
      }
    },
  }

  const itemEvents = (o: () => Obj) => ({
    onPointerDown(e: PointerEvent) {
      if (isTouchPointer(e.pointerType)) press.start(e, o().name)
    },
    onMouseDown(e: MouseEvent) {
      if (e.button === 1) return // middle click opens the link in a new tab
      // Focus stays on the list: a focused link inside a recycled row would vanish on scroll.
      e.preventDefault()
      readmeSelection()?.removeAllRanges() // kept by preventDefault, it would take the next Ctrl+C from the files
      focus()
    },
    onClick(e: MouseEvent) {
      e.preventDefault() // the name is a real link; a left click selects instead of navigating
      if (press.takeClick()) return
      if (!touched(e)) return props.dispatch(pointerAction(e, o().name))
      if (secondTap(e.timeStamp)) return // a double tap: its first tap opened something, this one lands on what came up
      if (touchSelecting() || (e.target as Element).closest(CHECK_ZONE)) return toggle(o().name)
      tapOpened(e.timeStamp)
      props.onOpen(o())
    },
    onDblClick(e: MouseEvent) {
      if (!touched(e)) props.onOpen(o()) // a double tap: the first tap has already opened it
    },
    onContextMenu(e: MouseEvent) {
      if (press.contextMenu(e)) {
        e.preventDefault()
        e.stopPropagation()
        return
      }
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
      if (press.takeClick()) return e.preventDefault() // the box keeps what the long press made of it
      if (touched(e)) toggle(o().name)
      else props.dispatch({ t: 'toggle', name: o().name })
      e.currentTarget.checked = props.sel.selected.has(o().name)
    },
    onDblClick(e: MouseEvent) {
      e.stopPropagation()
    },
  })

  const masterCheckEvents = {
    onMouseDown(e: MouseEvent) {
      e.preventDefault()
      readmeSelection()?.removeAllRanges()
      focus()
    },
    onClick(e: MouseEvent) {
      e.stopPropagation()
      const s = summary()
      if (s.total === 0) return
      if (s.all) {
        props.dispatch({ t: 'clear' })
        setTouchSelecting(false)
      } else {
        props.dispatch({ t: 'all' })
        if (touched(e)) setTouchSelecting(true)
      }
      syncMaster()
    },
    onDblClick(e: MouseEvent) {
      e.stopPropagation()
    },
  }

  return { kbd, indexOf, focus, summary, masterRef, gridEvents, areaEvents, itemEvents, checkEvents, masterCheckEvents }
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
