import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { createSignal, Show } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Dialog } from '~/ui/Dialog'
import { Drawer } from '~/ui/Drawer'
import { closeMenu, openMenu, openSheet } from '~/ui/Menu'
import { FENCE_MS, FENCE_PX, fenceTaps, installTapFence, swallowClick, tapFenced } from '~/ui/tapfence'

let clock = 1000
let undo: () => void
beforeEach(() => {
  clock = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  // jsdom's events are never trusted: here every click counts as the user's.
  undo = installTapFence(() => true)
})
afterEach(() => {
  undo()
  cleanup()
  closeMenu()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

// Presses and clicks land at (0, 0) unless told otherwise: the second tap of a double tap, where the first one was.
const touch = (el: Element = document.body, x = 0, y = 0) => fireEvent.pointerDown(el, { pointerType: 'touch', pointerId: 1, clientX: x, clientY: y })
const mouse = (el: Element = document.body) => fireEvent.pointerDown(el, { pointerType: 'mouse', pointerId: 1 })
function button(text = 'under') {
  const b = document.createElement('button')
  b.textContent = text
  const hit = vi.fn()
  b.addEventListener('click', hit)
  document.body.append(b)
  return { b, hit }
}

describe('tap fence', () => {
  it('after a touch, drops the clicks of the double-tap interval, then lets them through', () => {
    const { b, hit } = button()
    touch()
    fenceTaps()
    expect(tapFenced(0, 0)).toBe(true)
    expect(fireEvent.click(b)).toBe(false) // default prevented: no link, no check box
    expect(hit).not.toHaveBeenCalled()
    clock += FENCE_MS
    expect(tapFenced(0, 0)).toBe(false)
    fireEvent.click(b)
    expect(hit).toHaveBeenCalledTimes(1)
  })

  it('lets a quick tap somewhere else through: that is the tap you meant, not a double tap', () => {
    const { b, hit } = button()
    touch(document.body, 100, 600)
    fenceTaps()
    touch(b, 100, 600 - FENCE_PX - 12) // the sheet item above the one under the first tap
    fireEvent.click(b, { clientX: 100, clientY: 600 - FENCE_PX - 12 })
    expect(hit).toHaveBeenCalledTimes(1)
    touch(b, 104, 596)
    expect(fireEvent.click(b, { clientX: 104, clientY: 596 })).toBe(false)
    expect(hit).toHaveBeenCalledTimes(1)
  })

  it('leaves mouse clicks alone', () => {
    const { b, hit } = button()
    mouse()
    fenceTaps()
    fireEvent.click(b)
    expect(hit).toHaveBeenCalledTimes(1)
  })

  it('leaves clicks made by script alone (input.click() opening the file picker)', () => {
    undo()
    undo = installTapFence() // the browser's isTrusted: jsdom's clicks are all script-made
    const { b, hit } = button()
    touch()
    fenceTaps()
    b.click()
    expect(hit).toHaveBeenCalledTimes(1)
  })

  it('does nothing until installed', () => {
    undo()
    const { b, hit } = button()
    touch()
    fenceTaps()
    expect(tapFenced(0, 0)).toBe(false)
    fireEvent.click(b)
    expect(hit).toHaveBeenCalledTimes(1)
  })

  it('swallowClick eats the click that ends the press, and only that one', () => {
    const { b, hit } = button()
    swallowClick()
    expect(fireEvent.click(b)).toBe(false)
    expect(hit).not.toHaveBeenCalled()
    fireEvent.click(b)
    expect(hit).toHaveBeenCalledTimes(1)
  })

  it('swallowClick is forgotten by the next press (no later click is lost)', () => {
    const { b, hit } = button()
    swallowClick()
    touch(b)
    fireEvent.click(b)
    expect(hit).toHaveBeenCalledTimes(1)
  })
})

describe('layers fence a double tap off', () => {
  it('a bottom sheet opened by a tap: a second tap on its item does nothing; a later tap runs it', () => {
    const run = vi.fn()
    touch()
    openSheet([{ id: 'del', label: '删除', onSelect: run }])
    fireEvent.click(screen.getByText('删除'))
    expect(run).not.toHaveBeenCalled()
    expect(screen.queryByRole('menu')).not.toBeNull()
    clock += FENCE_MS
    fireEvent.click(screen.getByText('删除'))
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('a sheet opened by a tap stays up when the second tap lands on its scrim', () => {
    touch()
    openSheet([{ id: 'a', label: 'A', onSelect: () => {} }])
    fireEvent.click(document.querySelector('.sheet-scrim')!)
    expect(screen.queryByRole('menu')).not.toBeNull()
  })

  it('a menu closed by a tap: the second tap does not reach what it covered', () => {
    const { b, hit } = button()
    touch()
    openSheet([{ id: 'a', label: 'A', onSelect: () => {} }])
    clock += FENCE_MS
    fireEvent.click(screen.getByText('A'))
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(b)
    expect(hit).not.toHaveBeenCalled()
  })

  it('a dropdown opened by a tap is not closed by the second press on its button', () => {
    const { b } = button('menu')
    touch(b)
    openMenu(b.getBoundingClientRect(), [{ id: 'a', label: 'A', onSelect: () => {} }], { trigger: b })
    touch(b)
    expect(screen.queryByRole('menu')).not.toBeNull()
  })

  it('a menu used with the mouse fences nothing', () => {
    const run = vi.fn()
    mouse()
    openSheet([{ id: 'a', label: 'A', onSelect: run }])
    fireEvent.click(screen.getByText('A'))
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('a dialog: the second tap neither hits its buttons as it opens nor the page as it closes', () => {
    const { b, hit } = button()
    const [open, setOpen] = createSignal(false)
    const ok = vi.fn(() => setOpen(false))
    render(() => <Dialog open={open()} title="T" onClose={() => setOpen(false)} onConfirm={ok} />)
    touch()
    setOpen(true)
    fireEvent.click(screen.getByText('确定'))
    expect(ok).not.toHaveBeenCalled()
    clock += FENCE_MS
    fireEvent.click(screen.getByText('确定'))
    expect(ok).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(b)
    expect(hit).not.toHaveBeenCalled()
  })

  it('the drawer: closing it by a tap fences the list underneath', () => {
    const { b, hit } = button()
    const [open, setOpen] = createSignal(true)
    render(() => (
      <Show when={open()}>
        <Drawer label="文件夹" onClose={() => setOpen(false)} />
      </Show>
    ))
    clock += FENCE_MS
    touch()
    fireEvent.click(screen.getByLabelText('关闭'))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(b)
    expect(hit).not.toHaveBeenCalled()
  })
})
