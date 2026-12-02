import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Drawer } from '~/ui/Drawer'

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

function open(onClose = vi.fn()) {
  const opener = document.createElement('button')
  opener.textContent = 'opener'
  document.body.append(opener)
  opener.focus()
  const r = render(() => (
    <Drawer label="文件夹" onClose={onClose}>
      <button type="button">inside</button>
    </Drawer>
  ))
  return { ...r, onClose, opener, box: () => screen.getByRole('dialog') }
}

describe('Drawer', () => {
  it('is a labelled modal dialog that takes focus, drawn without the fading dialog scrim', () => {
    const { box } = open()
    expect(box().getAttribute('aria-modal')).toBe('true')
    expect(box().getAttribute('aria-label')).toBe('文件夹')
    expect(box().contains(document.activeElement)).toBe(true)
    expect(document.querySelector('.drawer-scrim')).not.toBeNull()
    expect(document.querySelector('.scrim')).toBeNull() // .scrim centres and fades; the drawer appears at once
  })

  it('closes on Esc, on the scrim and on ×, but not on a click inside', () => {
    const { box, onClose } = open()
    fireEvent.click(screen.getByText('inside'))
    fireEvent.click(box())
    expect(onClose).not.toHaveBeenCalled()
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    box().dispatchEvent(esc)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(esc.defaultPrevented).toBe(true)
    const scrim = document.querySelector('.drawer-scrim')!
    expect(fireEvent.mouseDown(scrim)).toBe(false) // focus stays inside
    fireEvent.click(scrim)
    expect(onClose).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button', { name: '关闭' }))
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('keeps its Esc to itself: neither the page around its owner nor the window sees it (no second Esc action)', () => {
    const onClose = vi.fn()
    const outer = vi.fn()
    const atWindow = vi.fn()
    window.addEventListener('keydown', atWindow)
    try {
      render(() => (
        // Solid passes events in a Portal up to the owner's handlers too.
        <div onKeyDown={outer}>
          <Drawer label="文件夹" onClose={onClose}>
            <button type="button">inside</button>
          </Drawer>
        </div>
      ))
      fireEvent.keyDown(screen.getByText('inside'), { key: 'Escape' })
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(outer).not.toHaveBeenCalled()
      expect(atWindow).not.toHaveBeenCalled()
      fireEvent.keyDown(screen.getByText('inside'), { key: 'a' }) // other keys are not held back
      expect(outer).toHaveBeenCalledTimes(1)
    } finally {
      window.removeEventListener('keydown', atWindow)
    }
  })

  it('keeps Tab inside', () => {
    const { box } = open()
    const close = screen.getByRole('button', { name: '关闭' })
    const inside = screen.getByText('inside')
    inside.focus()
    fireEvent.keyDown(inside, { key: 'Tab' })
    expect(document.activeElement).toBe(close)
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(inside)
    box().focus()
    fireEvent.keyDown(box(), { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(inside)
  })

  it('gives focus back to the opener when it goes away', () => {
    const { unmount, opener } = open()
    expect(document.activeElement).not.toBe(opener)
    unmount()
    expect(document.activeElement).toBe(opener)
  })

  it('closes on browser popstate and stops listening after unmount', () => {
    const { onClose, unmount } = open()
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(onClose).toHaveBeenCalledTimes(1)
    unmount()
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
