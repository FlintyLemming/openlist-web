import { describe, expect, it } from 'vitest'
import { inField, inMedia, viewerKey } from '~/pages/viewer/keys'

const key = (k: string, o: KeyboardEventInit = {}) => new KeyboardEvent('keydown', { key: k, ...o })

describe('viewerKey', () => {
  it('closes on Esc and steps through the files with ← and →', () => {
    expect(viewerKey(key('Escape'), false)).toBe('close')
    expect(viewerKey(key('ArrowLeft'), false)).toBe('prev')
    expect(viewerKey(key('ArrowRight'), false)).toBe('next')
  })

  it('leaves a field on Esc instead of closing, and leaves ← → to the caret', () => {
    expect(viewerKey(key('Escape'), true)).toBe('leave')
    expect(viewerKey(key('ArrowLeft'), true)).toBeNull()
    expect(viewerKey(key('ArrowRight'), true)).toBeNull()
  })

  it('ignores arrows with modifiers, keys while an IME composes, and other keys', () => {
    for (const m of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const) expect(viewerKey(key('ArrowRight', { [m]: true }), false)).toBeNull()
    expect(viewerKey(key('Escape', { isComposing: true }), false)).toBeNull()
    expect(viewerKey(key('Enter'), false)).toBeNull()
    expect(viewerKey(key('ArrowUp'), false)).toBeNull()
  })
})

describe('viewerKey over a media element', () => {
  it('leaves ← and → to the player, Esc still closes, PageUp / PageDown step through the files', () => {
    expect(viewerKey(key('ArrowLeft'), false, true)).toBeNull()
    expect(viewerKey(key('ArrowRight'), false, true)).toBeNull()
    expect(viewerKey(key('Escape'), false, true)).toBe('close')
    expect(viewerKey(key('PageUp'), false, true)).toBe('prev')
    expect(viewerKey(key('PageDown'), false, true)).toBe('next')
    expect(viewerKey(key('PageDown', { shiftKey: true }), false, true)).toBeNull()
  })
  it('PageUp / PageDown mean nothing elsewhere', () => {
    expect(viewerKey(key('PageDown'), false)).toBeNull()
  })
  it('knows a media element, and a check box is not one', () => {
    expect(inMedia(document.createElement('video'))).toBe(true)
    expect(inMedia(document.createElement('audio'))).toBe(true)
    expect(inMedia(document.createElement('input'))).toBe(false)
  })
})

describe('inField', () => {
  it('counts text inputs, the editor, selects and editable content as fields', () => {
    for (const tag of ['input', 'textarea', 'select']) expect(inField(document.createElement(tag))).toBe(true)
    const num = document.createElement('input')
    num.type = 'number'
    expect(inField(num)).toBe(true)
    const div = document.createElement('div')
    div.setAttribute('contenteditable', 'true')
    const span = document.createElement('span')
    div.append(span)
    expect(inField(span)).toBe(true)
  })

  it('leaves the keys to the viewer on buttons, check boxes and plain content', () => {
    const check = document.createElement('input')
    check.type = 'checkbox'
    expect(inField(check)).toBe(false)
    expect(inField(document.createElement('button'))).toBe(false)
    expect(inField(document.createElement('div'))).toBe(false)
    expect(inField(null)).toBe(false)
  })
})
