import { cleanup, fireEvent, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { closeMenu, openMenu, openSheet, type MenuItem } from '~/ui/Menu'

afterEach(() => {
  cleanup()
  closeMenu()
  document.body.innerHTML = ''
})

const items = (run = vi.fn()): MenuItem[] => [
  { id: 'a', label: 'Alpha', onSelect: run },
  { separator: true },
  { id: 'b', label: 'Beta', disabled: true, onSelect: run },
]

describe('openSheet (bottom action sheet)', () => {
  it('is the same menu over a scrim, with a name and no anchored position', () => {
    openSheet(items(), '更多')
    const menu = screen.getByRole('menu')
    expect(menu.classList.contains('sheet')).toBe(true)
    expect(menu.getAttribute('aria-label')).toBe('更多')
    expect(menu.parentElement!.classList.contains('sheet-scrim')).toBe(true)
    expect(menu.style.left).toBe('')
    expect(menu.style.top).toBe('')
    expect(document.activeElement).toBe(menu)
  })

  it('a press on the scrim does not close it at once (no tap-through); the click on it does', () => {
    openSheet(items())
    const scrim = document.querySelector('.sheet-scrim')!
    fireEvent.pointerDown(scrim)
    expect(screen.queryByRole('menu')).not.toBeNull()
    expect(fireEvent.mouseDown(scrim)).toBe(false)
    fireEvent.click(scrim)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('runs an item and closes; disabled items do nothing', () => {
    const run = vi.fn()
    openSheet(items(run))
    fireEvent.click(screen.getByText('Beta'))
    expect(run).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Alpha'))
    expect(run).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.sheet-scrim')).toBeNull()
  })

  it('keys work as in any menu; Esc closes and focus goes back', () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    const run = vi.fn()
    openSheet(items(run))
    const menu = screen.getByRole('menu')
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    fireEvent.keyDown(menu, { key: 'Enter' })
    expect(run).toHaveBeenCalledTimes(1)
    openSheet(items(run))
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(document.querySelector('.sheet-scrim')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it('an anchored menu is unchanged: no scrim, its own position, no name', () => {
    openMenu({ x: 10, y: 20 }, items())
    const menu = screen.getByRole('menu')
    expect(document.querySelector('.sheet-scrim')).toBeNull()
    expect(menu.classList.contains('sheet')).toBe(false)
    expect(menu.hasAttribute('aria-label')).toBe(false)
    expect(menu.style.left).toBe('10px')
    expect(menu.style.top).toBe('20px')
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
