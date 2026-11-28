import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Dialog, confirmDialog, promptDialog } from '~/ui/Dialog'
import { closeMenu, openMenu } from '~/ui/Menu'
import { toast } from '~/ui/Toast'
import { VirtualList } from '~/ui/VirtualList'
import { TextInput } from '~/ui/Field'

afterEach(() => {
  cleanup()
  closeMenu()
  document.body.innerHTML = ''
  vi.useRealTimers()
})

const tick = () => new Promise((r) => setTimeout(r, 0))

describe('Dialog', () => {
  it('closes on Escape and confirms on Enter', () => {
    const onClose = vi.fn()
    const onConfirm = vi.fn()
    render(() => (
      <Dialog open title="Hello" onClose={onClose} onConfirm={onConfirm}>
        <TextInput value="" onInput={() => {}} />
      </Dialog>
    ))
    const dlg = screen.getByRole('dialog')
    expect(dlg.getAttribute('aria-modal')).toBe('true')
    expect(dlg.getAttribute('aria-labelledby')).toBeTruthy()
    const input = dlg.querySelector('input')!
    expect(document.activeElement).toBe(input)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onConfirm).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('restores focus to the opener when closed', async () => {
    const btn = document.createElement('button')
    document.body.append(btn)
    btn.focus()
    const { unmount } = render(() => <Dialog open title="x" onClose={() => {}}>body</Dialog>)
    expect(document.activeElement).not.toBe(btn)
    unmount()
    expect(document.activeElement).toBe(btn)
  })

  it('confirmDialog resolves false when cancelled and true when confirmed', async () => {
    const p = confirmDialog({ title: 'Delete', message: 'Sure?' })
    await tick()
    fireEvent.click(screen.getByText('取消'))
    expect(await p).toBe(false)
    const q = confirmDialog({ title: 'Delete', message: 'Sure?', okText: 'Go' })
    await tick()
    fireEvent.click(screen.getByText('Go'))
    expect(await q).toBe(true)
  })

  it('promptDialog validates, selects the base name and resolves the value', async () => {
    const p = promptDialog({ title: 'Rename', initial: 'a.txt', selectBase: true, validate: (v) => (v ? null : 'empty') })
    await tick()
    const input = screen.getByRole('dialog').querySelector('input')!
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 1])
    fireEvent.input(input, { target: { value: '' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByText('empty')).toBeTruthy()
    fireEvent.input(input, { target: { value: 'b.txt' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(await p).toBe('b.txt')
  })
})

describe('VirtualList', () => {
  it('renders only visible rows for 10000 items', () => {
    const spy = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(280)
    const { container } = render(() => (
      <VirtualList count={10000} rowHeight={28} renderRow={(i) => <div class="r">row {i}</div>} />
    ))
    const n = container.querySelectorAll('.r').length
    expect(n).toBeGreaterThan(0)
    expect(n).toBeLessThanOrEqual(30)
    spy.mockRestore()
  })
})

describe('Menu', () => {
  it('items are keyboard navigable, skipping separators and disabled items', () => {
    const a = vi.fn(), b = vi.fn(), c = vi.fn()
    openMenu({ x: 10, y: 10 }, [
      { id: 'a', label: 'A', onSelect: a },
      { separator: true },
      { id: 'x', label: 'X', disabled: true, onSelect: vi.fn() },
      { id: 'b', label: 'B', onSelect: b },
      { id: 'c', label: 'C', onSelect: c },
    ])
    const menu = screen.getByRole('menu')
    expect(screen.getAllByRole('menuitem')).toHaveLength(4)
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    fireEvent.keyDown(menu, { key: 'Enter' })
    expect(b).toHaveBeenCalledTimes(1)
    expect(a).not.toHaveBeenCalled()
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('closes on Escape', () => {
    openMenu({ x: 0, y: 0 }, [{ id: 'a', label: 'A', onSelect: () => {} }])
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('Toast', () => {
  it('shows at most 3, expires after 4s (errors 6s) and runs the action', () => {
    vi.useFakeTimers()
    const onClick = vi.fn()
    toast.info('one')
    toast.info('two', { label: 'Undo', onClick })
    toast.info('three')
    toast.error('four')
    const texts = () => [...document.querySelectorAll('.toast-msg')].map((e) => e.textContent)
    expect(texts()).toEqual(['two', 'three', 'four'])
    vi.advanceTimersByTime(4100)
    expect(texts()).toEqual(['four'])
    vi.advanceTimersByTime(2000)
    expect(texts()).toEqual([])
    toast.success('ok', { label: 'Undo', onClick })
    fireEvent.click(screen.getByText('Undo'))
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(texts()).toEqual([])
  })
})
