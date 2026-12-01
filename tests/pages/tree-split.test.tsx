import { cleanup, fireEvent, render } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ fsDirs: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))

import { TreePane } from '~/pages/files/TreePane'
import { prefs, setPref } from '~/state/prefs'
import { appSheets, statements } from '../styles/sheets'

beforeEach(() => {
  api.fsDirs.mockResolvedValue({ code: 200, message: '', data: [] })
  setPref('treeWidth', 220)
  setPref('treeCollapsed', false)
})
afterEach(() => {
  cleanup()
  setPref('treeWidth', 220)
})

function pane() {
  render(() => <TreePane current="/" onSelect={() => {}} drawer={false} onDrawer={() => {}} />)
  const side = () => document.querySelector<HTMLElement>('.side')!
  return { split: document.querySelector<HTMLElement>('.fp-split')!, width: () => side().style.width }
}
const at = (pointerId: number, clientX: number, pointerType = 'touch') => ({ pointerId, clientX, pointerType })

describe('the folder tree splitter (T8 backlog)', () => {
  it('follows only the pointer that took it, and a cancelled drag (the browser took the touch) puts the width back', () => {
    const { split, width } = pane()
    fireEvent.pointerDown(split, at(1, 100))
    fireEvent.pointerMove(window, at(1, 150))
    expect(width()).toBe('270px')
    fireEvent.pointerMove(window, at(2, 400)) // another finger
    expect(width()).toBe('270px')
    fireEvent.pointerCancel(window, at(1, 150))
    expect(width()).toBe('220px')
    fireEvent.pointerMove(window, at(1, 300))
    fireEvent.pointerUp(window, at(1, 300))
    expect(width()).toBe('220px')
    expect(prefs.treeWidth).toBe(220)
  })

  it('a drag still going when the page goes saves nothing afterwards', () => {
    const { split } = pane()
    fireEvent.pointerDown(split, at(1, 100, 'mouse'))
    cleanup()
    fireEvent.pointerUp(window, at(1, 160, 'mouse'))
    expect(prefs.treeWidth).toBe(220)
  })

  it('a finished drag is kept, within 160–400px', () => {
    const { split, width } = pane()
    fireEvent.pointerDown(split, at(1, 100, 'mouse'))
    fireEvent.pointerUp(window, at(1, 900, 'mouse'))
    expect([width(), prefs.treeWidth]).toEqual(['400px', 400])
  })

  it('a touch on it drags the splitter instead of scrolling the page (touch-action: none)', () => {
    const rule = appSheets()
      .flatMap((css) => statements(css))
      .find(([sel]) => sel === '.fp-split')
    expect(rule?.[1]).toMatch(/touch-action:\s*none;/)
  })
})
