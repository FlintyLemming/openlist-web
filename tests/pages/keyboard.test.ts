import { describe, expect, it } from 'vitest'
import { fileKeymap, shouldHandlePageSelectAll } from '~/pages/files/keyboard'

const key = (k: string, o: KeyboardEventInit = {}) => new KeyboardEvent('keydown', { key: k, bubbles: true, ...o })
const map = (k: string, o: KeyboardEventInit = {}, view?: Parameters<typeof fileKeymap>[1]) => fileKeymap(key(k, o), view)

describe('fileKeymap', () => {
  it('moves the cursor: Shift extends, Ctrl/⌘ keeps the selection', () => {
    expect(map('ArrowDown')).toEqual({ action: { t: 'move', delta: 1 } })
    expect(map('ArrowUp')).toEqual({ action: { t: 'move', delta: -1 } })
    expect(map('ArrowDown', { shiftKey: true })).toEqual({ action: { t: 'move', delta: 1, extend: true } })
    expect(map('ArrowDown', { ctrlKey: true })).toEqual({ action: { t: 'move', delta: 1, keep: true } })
    expect(map('ArrowUp', { metaKey: true })).toEqual({ action: { t: 'move', delta: -1, keep: true } })
    expect(map('PageDown', {}, { page: 12 })).toEqual({ action: { t: 'move', delta: 12 } })
    expect(map('PageUp', { shiftKey: true }, { page: 12 })).toEqual({ action: { t: 'move', delta: -12, extend: true } })
    expect(map('Home')).toEqual({ action: { t: 'home' } })
    expect(map('End', { shiftKey: true })).toEqual({ action: { t: 'end', extend: true } })
    expect(map('Home', { ctrlKey: true })).toEqual({ action: { t: 'move', delta: -Infinity, keep: true } })
    expect(map('End', { metaKey: true })).toEqual({ action: { t: 'move', delta: Infinity, keep: true } })
  })

  it('moves by a row in the grid and leaves left/right to the browser in the table', () => {
    expect(map('ArrowDown', {}, { cols: 4, page: 8 })).toEqual({ action: { t: 'move', delta: 4 } })
    expect(map('ArrowUp', { shiftKey: true }, { cols: 4, page: 8 })).toEqual({ action: { t: 'move', delta: -4, extend: true } })
    expect(map('ArrowRight', {}, { cols: 4, page: 8 })).toEqual({ action: { t: 'move', delta: 1 } })
    expect(map('ArrowLeft', {}, { cols: 4, page: 8 })).toEqual({ action: { t: 'move', delta: -1 } })
    expect(map('ArrowRight')).toBeNull()
  })

  it('maps selection keys and commands', () => {
    expect(map(' ')).toEqual({ action: { t: 'space' } })
    expect(map(' ', { ctrlKey: true })).toEqual({ action: { t: 'space' } })
    expect(map('Escape')).toEqual({ action: { t: 'clear' } })
    expect(map('a', { ctrlKey: true })).toEqual({ command: 'selectAll' })
    expect(map('A', { metaKey: true, shiftKey: true })).toEqual({ command: 'selectAll' })
    expect(map('Enter')).toEqual({ command: 'open' })
    expect(map('Backspace')).toEqual({ command: 'up' })
    expect(map('ArrowUp', { altKey: true })).toEqual({ command: 'up' })
    expect(map('Delete')).toEqual({ command: 'delete' })
    expect(map('Backspace', { metaKey: true })).toEqual({ command: 'delete' })
    expect(map('F2')).toEqual({ command: 'rename' })
    expect(map('c', { ctrlKey: true })).toEqual({ command: 'copy' })
    expect(map('x', { metaKey: true })).toEqual({ command: 'cut' })
    expect(map('v', { ctrlKey: true })).toEqual({ command: 'paste' })
    expect(map('с', { ctrlKey: true, code: 'KeyC' })).toEqual({ command: 'copy' }) // Cyrillic layout
  })

  it('hands printable characters to type-to-select', () => {
    expect(map('f')).toEqual({ type: 'f' })
    expect(map('F', { shiftKey: true })).toEqual({ type: 'F' })
    expect(map('-')).toEqual({ type: '-' })
    expect(map('某')).toEqual({ type: '某' })
    expect(map('z', { ctrlKey: true })).toBeNull()
    expect(map('f', { altKey: true })).toBeNull()
    expect(map('Tab')).toBeNull()
    expect(map('Process', { isComposing: true })).toBeNull()
  })

  it('does nothing inside text fields', () => {
    for (const tag of ['input', 'textarea']) {
      const el = document.createElement(tag)
      document.body.append(el)
      let r: unknown = 'unset'
      el.addEventListener('keydown', (e) => (r = fileKeymap(e)))
      el.dispatchEvent(key('ArrowDown'))
      expect(r).toBeNull()
      el.remove()
    }
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    document.body.append(editable)
    let r: unknown = 'unset'
    editable.addEventListener('keydown', (e) => (r = fileKeymap(e)))
    editable.dispatchEvent(key('a'))
    expect(r).toBeNull()
    editable.remove()
  })
})

describe('shouldHandlePageSelectAll', () => {
  it('accepts Ctrl/⌘+A (including non-Latin physical KeyA) and rejects modifiers or defaultPrevented', () => {
    expect(shouldHandlePageSelectAll(key('a', { ctrlKey: true }))).toBe(true)
    expect(shouldHandlePageSelectAll(key('A', { metaKey: true }))).toBe(true)
    expect(shouldHandlePageSelectAll(key('ф', { ctrlKey: true, code: 'KeyA' }))).toBe(true)
    expect(shouldHandlePageSelectAll(key('a', { ctrlKey: true, shiftKey: true }))).toBe(false)
    expect(shouldHandlePageSelectAll(key('a', { ctrlKey: true, altKey: true }))).toBe(false)
    expect(shouldHandlePageSelectAll(key('a'))).toBe(false)
    expect(shouldHandlePageSelectAll(key('c', { ctrlKey: true }))).toBe(false)
    expect(shouldHandlePageSelectAll(key('a', { ctrlKey: true, isComposing: true }))).toBe(false)
    const prevented = key('a', { ctrlKey: true, cancelable: true })
    prevented.preventDefault()
    expect(shouldHandlePageSelectAll(prevented)).toBe(false)
  })

  it('yields to text fields, readme/announcement text, and modal/menu overlays', () => {
    const input = document.createElement('input')
    document.body.append(input)
    let got: boolean | null = null
    input.addEventListener('keydown', (e) => (got = shouldHandlePageSelectAll(e)))
    input.dispatchEvent(key('a', { ctrlKey: true }))
    expect(got).toBe(false)
    input.remove()

    const ann = document.createElement('div')
    ann.className = 'ann'
    ann.textContent = 'Notice'
    document.body.append(ann)
    got = null
    ann.addEventListener('keydown', (e) => (got = shouldHandlePageSelectAll(e)))
    ann.dispatchEvent(key('a', { ctrlKey: true }))
    expect(got).toBe(false)
    const r = document.createRange()
    r.selectNodeContents(ann)
    getSelection()!.removeAllRanges()
    getSelection()!.addRange(r)
    expect(shouldHandlePageSelectAll(key('a', { ctrlKey: true }))).toBe(false)
    getSelection()!.removeAllRanges()
    ann.remove()

    for (const [cls, role] of [['vw', null], ['dlg', null], ['drawer', null], ['', 'menu'], ['', 'dialog']] as const) {
      const overlay = document.createElement('div')
      if (cls) overlay.className = cls
      if (role) overlay.setAttribute('role', role)
      document.body.append(overlay)
      expect(shouldHandlePageSelectAll(key('a', { ctrlKey: true })), cls || role || '').toBe(false)
      overlay.remove()
    }
  })

  it('allows page-level Ctrl/⌘+A when focused on a checkbox while fileKeymap still leaves Space to the checkbox', () => {
    const ck = document.createElement('input')
    ck.type = 'checkbox'
    document.body.append(ck)
    ck.focus()
    let handled: boolean | null = null
    let mapped: unknown = 'unset'
    ck.addEventListener('keydown', (e) => {
      if (e.key === 'a') handled = shouldHandlePageSelectAll(e)
      if (e.key === ' ') mapped = fileKeymap(e)
    })
    ck.dispatchEvent(key('a', { ctrlKey: true }))
    ck.dispatchEvent(key(' '))
    expect(handled).toBe(true)
    expect(mapped).toBeNull()
    ck.remove()
  })
})
