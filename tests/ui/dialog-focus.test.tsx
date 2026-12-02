import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Dialog, confirmDialog, promptDialog } from '~/ui/Dialog'
import { TextInput } from '~/ui/Field'
import { setFocusHome } from '~/ui/focus'

let undo: (() => void) | null = null
afterEach(() => {
  undo?.()
  undo = null
  cleanup()
  document.body.innerHTML = ''
})

const tick = () => new Promise((r) => setTimeout(r, 0))
/** The page's main list, where focus belongs when a dialog's opener cannot take it back. */
function home() {
  const list = document.createElement('div')
  list.tabIndex = 0
  document.body.append(list)
  undo = setFocusHome(() => list)
  return list
}
/** Opens a confirm dialog and closes it with `how` (the dialog's root is torn down a microtask after it resolves). */
async function confirmThen(how: 'cancel' | 'ok') {
  const p = confirmDialog({ title: 'T', message: 'm' })
  await tick()
  if (how === 'cancel') fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  else fireEvent.click(screen.getByRole('button', { name: '确定' }))
  await p
  await tick()
}

describe('focus after a dialog closes (a dialog opened from a menu item)', () => {
  it('goes to the focus home when nothing had focus before (the menu gave it back to the page itself)', async () => {
    const list = home()
    ;(document.activeElement as HTMLElement | null)?.blur()
    expect(document.activeElement).toBe(document.body)
    await confirmThen('cancel')
    expect(document.activeElement).toBe(list)
    list.blur()
    await confirmThen('ok')
    expect(document.activeElement).toBe(list)
  })

  it('goes to the focus home when the opener has gone meanwhile', async () => {
    const list = home()
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    const p = confirmDialog({ title: 'T', message: 'm' })
    await tick()
    opener.remove()
    fireEvent.click(screen.getByRole('button', { name: '确定' }))
    await p
    await tick()
    expect(document.activeElement).toBe(list)
  })

  it('still goes back to an opener that is there, and stays put without a home', async () => {
    home()
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    await confirmThen('cancel')
    expect(document.activeElement).toBe(opener)
    undo!()
    undo = null
    opener.blur()
    await confirmThen('cancel')
    expect(document.activeElement).toBe(document.body)
  })

  it('a home that was replaced is not cleared by the old undo', async () => {
    const first = home()
    const keep = undo!
    const second = home()
    keep()
    await confirmThen('cancel')
    expect(document.activeElement).toBe(second)
    expect(document.activeElement).not.toBe(first)
  })
})

describe('an opener that is still there but cannot take focus (T15 carry-over)', () => {
  it('sends focus home: e.g. a button that was disabled while the dialog was open', async () => {
    const list = home()
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    expect(document.activeElement).toBe(opener)
    const p = confirmDialog({ title: 'T', message: 'm' })
    await tick()
    opener.disabled = true
    fireEvent.click(screen.getByRole('button', { name: '确定' }))
    await p
    await tick()
    expect(opener.isConnected).toBe(true)
    expect(document.activeElement).toBe(list)
  })

  it('or an element that was made unfocusable (its tabindex removed)', async () => {
    const list = home()
    const opener = document.createElement('div')
    opener.tabIndex = 0
    document.body.append(opener)
    opener.focus()
    const p = confirmDialog({ title: 'T', message: 'm' })
    await tick()
    opener.removeAttribute('tabindex')
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    await p
    await tick()
    expect(document.activeElement).toBe(list)
  })
})

describe('coarse-pointer dialog focus (avoid popping mobile virtual keyboard on open)', () => {
  it('focuses the dialog container instead of the first input when (pointer: coarse) matches', async () => {
    const origMM = globalThis.matchMedia
    globalThis.matchMedia = vi.fn((q: string) => ({ matches: q === '(pointer: coarse)' }) as MediaQueryList)
    try {
      render(() => (
        <Dialog open title="Input" onClose={() => {}}>
          <TextInput value="" onInput={() => {}} />
        </Dialog>
      ))
      const dlg = screen.getByRole('dialog')
      expect(document.activeElement).toBe(dlg)

      const p = promptDialog({ title: 'Rename', initial: 'a.txt' })
      await tick()
      const promptDlg = screen.getByRole('dialog', { name: 'Rename' })
      expect(document.activeElement).toBe(promptDlg)
      fireEvent.keyDown(promptDlg, { key: 'Escape' })
      expect(await p).toBeNull()
    } finally {
      globalThis.matchMedia = origMM
    }
  })
})
