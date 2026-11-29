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

  it('keeps Esc working after the scrim is clicked and does not close on it', () => {
    const onClose = vi.fn()
    render(() => <Dialog open title="x" onClose={onClose}>body</Dialog>)
    const scrim = document.querySelector('.scrim')!
    expect(fireEvent.mouseDown(scrim)).toBe(false) // default prevented: focus stays in the dialog
    fireEvent.click(scrim)
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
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

describe('Menu close paths', () => {
  const open = () => openMenu({ x: 0, y: 0 }, [{ id: 'a', label: 'A', onSelect: () => {} }])
  it('closes on outside pointerdown but not on pointerdown inside', () => {
    open()
    fireEvent.pointerDown(screen.getByRole('menuitem'))
    expect(screen.queryByRole('menu')).not.toBeNull()
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
  })
  it('closes on page scroll', () => {
    open()
    fireEvent.scroll(document)
    expect(screen.queryByRole('menu')).toBeNull()
  })
  it('closes on window blur', () => {
    open()
    fireEvent.blur(window)
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('VirtualList scrolling', () => {
  const mount = (api?: (a: any) => void) => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(280)
    return render(() => (
      <VirtualList
        count={1000}
        rowHeight={28}
        ref={api}
        before={<div class="b">before</div>}
        after={<div class="a">after</div>}
        renderRow={(i) => <div class="r">{i}</div>}
      />
    ))
  }
  const rows = (c: HTMLElement) => [...c.querySelectorAll('.r')].map((e) => Number(e.textContent))
  afterEach(() => vi.restoreAllMocks())

  it('renders the right rows after a scroll and keeps before -> rows -> after order', () => {
    const { container } = mount()
    const box = container.querySelector('.vlist') as HTMLElement
    expect(rows(container)[0]).toBe(0)
    box.scrollTop = 2800
    fireEvent.scroll(box)
    const r = rows(container)
    expect(r[0]).toBe(90)
    expect(r[r.length - 1]).toBe(119)
    const kids = [...box.children].map((e) => e.className)
    expect(kids).toEqual(['b', 'vlist-area', 'a'])
  })

  it('scrollToIndex brings a far row into view', () => {
    let api: any
    const { container } = mount((a) => (api = a))
    api.scrollToIndex(500)
    expect(api.scrollTop()).toBe(501 * 28 - 280 + 0)
    expect(rows(container)).toContain(500)
  })

  it('scrollToIndex keeps rows above it out from under a sticky header', () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(280)
    let api: any
    render(() => <VirtualList count={1000} rowHeight={28} stickyTop={28} ref={(a) => (api = a)} renderRow={(i) => <div>{i}</div>} />)
    api.scrollToIndex(500)
    expect(api.scrollTop()).toBe(501 * 28 - 280)
    api.scrollToIndex(10)
    expect(api.scrollTop()).toBe(10 * 28 - 28)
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

  it('still caps at 3 after the host element was removed and re-created', () => {
    toast.info('a'); toast.info('b')
    document.body.innerHTML = ''
    toast.info('c'); toast.info('d')
    const texts = [...document.querySelectorAll('.toast-msg')].map((e) => e.textContent)
    expect(texts).toEqual(['b', 'c', 'd'])
  })
})
