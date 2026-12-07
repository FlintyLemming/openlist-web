import { cleanup, createEvent, fireEvent, render, screen } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'
import { emptySel, reduceSel, type SelAction } from '~/lib/selection'
import { FileGrid } from '~/pages/files/FileGrid'
import { FileTable } from '~/pages/files/FileTable'
import { forgetTaps, setTouchSelecting, touchSelecting } from '~/pages/files/touch'
import type { FileViewProps } from '~/pages/files/view'
import { initViewport } from '~/state/viewport'
import { useNarrow } from '../viewport'

const mk = (name: string): Obj => ({ name, size: 2048, is_dir: false, modified: '', created: '', sign: '', thumb: '', type: 0 })

function mount(View: (p: FileViewProps) => unknown = FileTable) {
  const objs = ['a', 'b', 'c'].map(mk)
  const [sel, setSel] = createSignal(emptySel)
  const order = objs.map((o) => o.name)
  const dispatch = vi.fn((a: SelAction) => setSel((s) => reduceSel(s, a, order)))
  const onOpen = vi.fn()
  const onContextMenu = vi.fn()
  const V = View as typeof FileTable
  const r = render(() => <V objs={objs} sel={sel()} dispatch={dispatch} onOpen={onOpen} onContextMenu={onContextMenu} hrefOf={() => '#'} />)
  const item = (n: string) => screen.getByText(n).closest('.ft-row, .fg-tile') as HTMLElement
  const picked = () => [...sel().selected].sort()
  return { ...r, dispatch, onOpen, onContextMenu, item, picked, root: () => screen.getByRole('grid') }
}

const touch = { pointerType: 'touch', pointerId: 1, clientX: 5, clientY: 5 }
const press = (el: Element, o: Partial<typeof touch> = {}) => fireEvent.pointerDown(el, { ...touch, ...o })
const lift = (el: Element, o: Partial<typeof touch> = {}) => fireEvent.pointerUp(el, { ...touch, ...o })
const tap = (el: Element) => {
  press(el)
  lift(el)
  fireEvent.click(el)
}
const longPress = (el: Element) => {
  press(el)
  vi.advanceTimersByTime(500)
  lift(el)
  fireEvent.click(el) // iOS may still click after a long hold
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600)
})
afterEach(() => {
  cleanup()
  setTouchSelecting(false)
  forgetTaps() // each test starts without a double tap in progress
  initViewport(undefined)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('touch on the file list (spec §8.4, §15)', () => {
  it('a tap opens', () => {
    const { item, onOpen, dispatch } = mount()
    tap(item('b'))
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'b' }))
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('a 500 ms press selects that item and enters multi-select: taps then toggle, and the mode ends with the selection', () => {
    const { item, onOpen, picked, root } = mount()
    press(item('b'))
    vi.advanceTimersByTime(499)
    expect(picked()).toEqual([])
    vi.advanceTimersByTime(1)
    expect(picked()).toEqual(['b'])
    expect(touchSelecting()).toBe(true)
    expect(root().classList.contains('selecting')).toBe(true)
    lift(item('b'))
    fireEvent.click(item('b')) // the click after the hold is swallowed
    expect(picked()).toEqual(['b'])
    tap(item('c'))
    expect(picked()).toEqual(['b', 'c'])
    tap(item('b'))
    tap(item('c'))
    expect(picked()).toEqual([])
    expect(touchSelecting()).toBe(false)
    expect(root().classList.contains('selecting')).toBe(false)
    expect(onOpen).not.toHaveBeenCalled()
    tap(item('a'))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('entering the mode replaces an earlier selection (the file last viewed) instead of adding to it', () => {
    const { item, picked, dispatch } = mount()
    dispatch({ t: 'click', name: 'a' })
    longPress(item('c'))
    expect(picked()).toEqual(['c'])
    longPress(item('a')) // inside the mode a long press toggles like a tap
    expect(picked()).toEqual(['a', 'c'])
  })

  it('moving, a cancelled pointer, a scroll or a second finger cancel the press', () => {
    const { item, picked, container } = mount()
    press(item('a'))
    fireEvent.pointerMove(item('a'), { ...touch, clientX: 30 })
    vi.advanceTimersByTime(600)
    lift(item('a'))
    press(item('a'))
    fireEvent.pointerCancel(item('a'), touch)
    vi.advanceTimersByTime(600)
    press(item('a'))
    fireEvent.scroll(container.querySelector('.ft-body')!)
    vi.advanceTimersByTime(600)
    lift(item('a'))
    press(item('a'))
    press(item('b'), { pointerId: 2 })
    vi.advanceTimersByTime(600)
    expect(picked()).toEqual([])
  })

  it("the browser's own long-press menu selects at once, only once, and shows no menu", () => {
    const { item, picked, onContextMenu, dispatch } = mount()
    press(item('b'))
    vi.advanceTimersByTime(300)
    const ev = createEvent.contextMenu(item('b'))
    Object.defineProperty(ev, 'pointerType', { value: 'touch' })
    fireEvent(item('b'), ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(onContextMenu).not.toHaveBeenCalled()
    expect(picked()).toEqual(['b'])
    vi.advanceTimersByTime(500)
    expect(dispatch).toHaveBeenCalledTimes(1)
  })

  it('a tap on the check box, or anywhere in its cell, toggles and enters the mode', () => {
    const { item, picked, onOpen } = mount()
    tap(item('a').querySelector('input')!)
    expect(picked()).toEqual(['a'])
    expect(touchSelecting()).toBe(true)
    tap(item('b').querySelector('.ft-ck')!)
    expect(picked()).toEqual(['a', 'b'])
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('the first tap, outside multi-select, on the space around the check box selects instead of opening', () => {
    const { item, picked, onOpen } = mount()
    tap(item('b').querySelector('.ft-ck')!)
    expect(onOpen).not.toHaveBeenCalled()
    expect(picked()).toEqual(['b'])
    expect(touchSelecting()).toBe(true)
  })

  it('a second finger anywhere else, even outside the items (the header, the blank area), cancels the press', () => {
    const { item, picked, root, container } = mount()
    press(item('a'))
    press(container.querySelector('.ft-head')!, { pointerId: 2 })
    vi.advanceTimersByTime(600)
    expect(picked()).toEqual([])
    lift(item('a'))
    press(item('b'))
    press(root(), { pointerId: 3 })
    vi.advanceTimersByTime(600)
    expect(picked()).toEqual([])
  })

  it('a long press that ends on the check box does not toggle it back', () => {
    const { item, picked } = mount()
    const box = item('a').querySelector('input')!
    longPress(box)
    expect(picked()).toEqual(['a'])
    expect(box.checked).toBe(true)
  })

  it('the double tap that follows a tap opens nothing more', () => {
    const { item, onOpen } = mount()
    tap(item('a'))
    fireEvent.dblClick(item('a'))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it("a double tap's second tap opens nothing, whatever is under it now; a tap after the double-tap interval opens", () => {
    const { item, onOpen, picked } = mount()
    tap(item('a')) // opens: a folder's listing may already be where the finger comes down again
    vi.advanceTimersByTime(200)
    tap(item('b'))
    fireEvent.dblClick(item('b'))
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'a' }))
    expect(picked()).toEqual([])
    vi.advanceTimersByTime(400)
    tap(item('b'))
    expect(onOpen).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'b' }))
  })

  it('the guard outlives the list (a folder opened by the first tap remounts it), and a mouse is never held back', () => {
    const first = mount()
    tap(first.item('a'))
    first.unmount()
    const next = mount()
    tap(next.item('a'))
    expect(next.onOpen).not.toHaveBeenCalled()
    fireEvent.pointerDown(next.item('b'), { pointerType: 'mouse', pointerId: 9 })
    fireEvent.dblClick(next.item('b'))
    expect(next.onOpen).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'b' }))
  })

  it('a mouse keeps the desktop rules, also right after a touch long press', () => {
    const { item, picked, onOpen, onContextMenu, dispatch } = mount()
    press(item('a'))
    vi.advanceTimersByTime(500) // Android: no click follows the hold
    lift(item('a'))
    fireEvent.pointerDown(item('c'), { pointerType: 'mouse', pointerId: 9 })
    fireEvent.click(item('c'))
    expect(picked()).toEqual(['c'])
    fireEvent.pointerDown(item('b'), { pointerType: 'mouse', pointerId: 9 })
    fireEvent.click(item('b'), { ctrlKey: true })
    expect(picked()).toEqual(['b', 'c'])
    expect(dispatch.mock.calls.map(([a]) => a.t)).toEqual(['click', 'click', 'toggle'])
    fireEvent.dblClick(item('b'))
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'b' }))
    const ev = createEvent.contextMenu(item('a'))
    fireEvent(item('a'), ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(onContextMenu).toHaveBeenCalledWith(ev, expect.objectContaining({ name: 'a' }))
  })

  it('a view that goes away mid-press never fires', () => {
    const { item, dispatch, unmount } = mount()
    press(item('a'))
    unmount()
    vi.advanceTimersByTime(1000)
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('tapping the table header checkbox selects all and enters multi-select, and tapping again clears and exits', () => {
    const { picked, root } = mount()
    const master = screen.getByRole('checkbox', { name: '全选' }) as HTMLInputElement
    tap(master)
    expect(picked()).toEqual(['a', 'b', 'c'])
    expect(touchSelecting()).toBe(true)
    expect(root().classList.contains('selecting')).toBe(true)
    expect(master.checked).toBe(true)
    expect(master.getAttribute('aria-label')).toBe('取消全选')

    tap(master)
    expect(picked()).toEqual([])
    expect(touchSelecting()).toBe(false)
    expect(root().classList.contains('selecting')).toBe(false)
    expect(master.checked).toBe(false)
  })
})

describe('touch on the grid', () => {
  it('a long press selects the tile; a tap in the check box corner toggles; a tap elsewhere opens', () => {
    const { item, picked, onOpen, root } = mount(FileGrid)
    longPress(item('b'))
    expect(picked()).toEqual(['b'])
    expect(root().classList.contains('selecting')).toBe(true)
    tap(item('a').querySelector('.fg-ck')!)
    expect(picked()).toEqual(['a', 'b'])
    tap(item('a').querySelector('.fg-name')!)
    tap(item('b').querySelector('.fg-thumb')!)
    expect(picked()).toEqual([])
    expect(onOpen).not.toHaveBeenCalled()
    tap(item('c').querySelector('.fg-name')!)
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'c' }))
  })

  it('the first tap, outside multi-select, on the check box corner of a tile selects it instead of opening', () => {
    const { item, picked, onOpen } = mount(FileGrid)
    tap(item('c').querySelector('.fg-ck')!)
    expect(onOpen).not.toHaveBeenCalled()
    expect(picked()).toEqual(['c'])
    expect(touchSelecting()).toBe(true)
  })

  it('a right click on a tile opens the item menu for it (desktop)', () => {
    const { item, onContextMenu } = mount(FileGrid)
    fireEvent.pointerDown(item('b'), { pointerType: 'mouse', button: 2 })
    const ev = createEvent.contextMenu(item('b'))
    fireEvent(item('b'), ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(onContextMenu).toHaveBeenCalledWith(ev, expect.objectContaining({ name: 'b' }))
  })

  it('fills 3 equal columns on narrow screens and scales row height dynamically; pen opens on narrow', () => {
    useNarrow()
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390)
    const { root, item, onOpen } = mount(FileGrid)
    expect(root().style.getPropertyValue('--fg-cols')).toBe('3')
    expect(parseInt(root().style.getPropertyValue('--fg-rh'), 10)).toBeGreaterThanOrEqual(130)
    fireEvent.pointerDown(item('a'), { pointerType: 'pen', pointerId: 4, clientX: 5, clientY: 5 })
    fireEvent.pointerUp(item('a'), { pointerType: 'pen', pointerId: 4, clientX: 5, clientY: 5 })
    fireEvent.click(item('a'))
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'a' }))
  })

  it('the grid select-all bar tracks tri-state, toggles all/clear, enters touch multi-select on tap, and preserves grid focus', () => {
    const { item, picked, root, onContextMenu, container, unmount } = mount(FileGrid)
    const bar = container.querySelector('.fg-bar')!
    const master = screen.getByRole('checkbox', { name: '全选' }) as HTMLInputElement
    expect(master.checked).toBe(false)
    expect(master.indeterminate).toBe(false)
    expect(bar.querySelector('.fg-bar-cnt')).toBeNull()

    // Partial selection shows indeterminate and count
    fireEvent.pointerDown(item('a'), { pointerType: 'mouse', pointerId: 9 })
    fireEvent.click(item('a'))
    expect(master.indeterminate).toBe(true)
    expect(master.checked).toBe(false)
    expect(bar.querySelector('.fg-bar-cnt')?.textContent).toBe('1 / 3')

    // Clicking blank area of .fg-bar keeps selection; right-click does not open blank context menu
    fireEvent.click(bar)
    expect(picked()).toEqual(['a'])
    fireEvent.contextMenu(bar)
    expect(onContextMenu).not.toHaveBeenCalled()

    // Mouse click on label keeps focus on .fg and selects all
    const lbl = bar.querySelector('.fg-bar-lbl')!
    const md = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    lbl.dispatchEvent(md)
    expect(md.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(root())
    fireEvent.click(master)
    expect(picked()).toEqual(['a', 'b', 'c'])
    expect(master.checked).toBe(true)
    expect(master.indeterminate).toBe(false)
    expect(screen.getByRole('checkbox', { name: '取消全选' })).toBe(master)
    expect(bar.querySelector('.fg-bar-cnt')?.textContent).toBe('3 / 3')

    // Click again clears
    fireEvent.click(master)
    expect(picked()).toEqual([])
    expect(bar.querySelector('.fg-bar-cnt')).toBeNull()

    // Touch tap enters touch multi-select
    tap(master)
    expect(picked()).toEqual(['a', 'b', 'c'])
    expect(touchSelecting()).toBe(true)
    tap(master)
    expect(picked()).toEqual([])
    expect(touchSelecting()).toBe(false)
    unmount()

    // Empty grid disables the master checkbox
    render(() => <FileGrid objs={[]} sel={emptySel} dispatch={vi.fn()} onOpen={vi.fn()} hrefOf={() => '#'} />)
    const emptyCb = screen.getByRole('checkbox', { name: '全选' }) as HTMLInputElement
    expect(emptyCb.disabled).toBe(true)
    expect(emptyCb.checked).toBe(false)
  })
})
