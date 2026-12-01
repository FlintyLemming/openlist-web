import { cleanup, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData, Obj } from '~/api/types'
import { appSheets } from '../styles/sheets'

// F20 / F21: phone swipes over documents. A read-only text and a Markdown preview switch files; only a touch that starts
// in something that scrolls sideways (a wide table, a code block) stays there.
const api = vi.hoisted(() => ({ fsGet: vi.fn(), fsList: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('~/state/session', async (orig) => ({ ...(await orig<object>()), setting: () => '', me: () => ({ base_path: '/' }), token: () => 'tok' }))

import { noSwipe } from '~/pages/viewer/gestures'
import { Viewer } from '~/pages/viewer/Viewer'
import { dir } from '~/state/files'
import { Markdown } from '~/ui/Markdown'

const obj = (name: string): Obj => ({ name, size: 5, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: 4 })
const got = (name: string): FsGetData => ({ ...obj(name), raw_url: `http://h/p/a/${name}`, readme: '', header: '', provider: 'Local', related: null })

type P = { clientX: number; clientY: number }
const touchEvent = (type: string, touches: P[], changed: P[]) => {
  const e = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperties(e, { touches: { value: touches }, changedTouches: { value: changed } })
  return e
}
const swipe = (el: Element, x0: number, x1: number) => {
  el.dispatchEvent(touchEvent('touchstart', [{ clientX: x0, clientY: 100 }], [{ clientX: x0, clientY: 100 }]))
  el.dispatchEvent(touchEvent('touchend', [], [{ clientX: x1, clientY: 110 }]))
}
const settle = () => new Promise((r) => setTimeout(r, 20))

beforeEach(() => {
  api.fsGet.mockImplementation(async (p: string) => ({ code: 200, message: '', data: got(p.slice(p.lastIndexOf('/') + 1)) }))
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode('hello').buffer })))
})
afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
  document.head.querySelectorAll('style[data-test]').forEach((s) => s.remove())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('noSwipe over text', () => {
  const stage = (html: string) => {
    const s = document.createElement('div')
    s.innerHTML = html
    document.body.append(s)
    return s
  }

  it('lets a read-only text through, keeps the editor', () => {
    const s = stage('<textarea class="ro" readonly>some text</textarea><textarea class="rw">x</textarea>')
    expect(noSwipe(s.querySelector('.ro')!, { clientY: 0 }, s)).toBe(false)
    expect(noSwipe(s.querySelector('.rw')!, { clientY: 0 }, s)).toBe(true)
  })

  it('keeps a read-only text that has a selection in it (its handles are being dragged)', () => {
    const s = stage('<textarea readonly>some text</textarea>')
    const ta = s.querySelector('textarea')!
    ta.setSelectionRange(2, 6)
    expect(noSwipe(ta, { clientY: 0 }, s)).toBe(true)
  })
})

describe('a wide table in rendered Markdown (F21)', () => {
  it('scrolls by itself: a swipe that starts beside it switches, one that starts on it stays', async () => {
    const style = document.createElement('style')
    style.dataset.test = ''
    style.textContent = appSheets().join('\n')
    document.head.append(style)
    const { container } = render(() => (
      <div class="vw-stage">
        <Markdown source={'Intro text\n\n| a | b | c |\n|---|---|---|\n| 1 | 2 | 3 |\n\nOutro'} />
      </div>
    ))
    const table = await waitFor(() => container.querySelector<HTMLElement>('.md table') ?? Promise.reject(new Error('not yet')))
    const s = container.querySelector<HTMLElement>('.vw-stage')!
    const md = container.querySelector<HTMLElement>('.md')!
    const scroller = table.parentElement!
    expect(scroller).not.toBe(md) // the document itself no longer carries the table's width
    expect(getComputedStyle(scroller).overflowX).toBe('auto')
    // A phone: the table is 900px wide in a 343px column; its own box scrolls, so the document fits.
    Object.defineProperties(scroller, { scrollWidth: { value: 900 }, clientWidth: { value: 343 } })
    Object.defineProperties(md, { scrollWidth: { value: 343 }, clientWidth: { value: 343 } })
    expect(noSwipe(md.querySelector('p')!, { clientY: 0 }, s)).toBe(false)
    expect(noSwipe(table.querySelector('td')!, { clientY: 0 }, s)).toBe(true)
  })
})

describe('Viewer swipes over a read-only text file (F20)', () => {
  it('switches files from the text itself', async () => {
    api.fsList.mockResolvedValue({ code: 200, message: '', data: { content: [obj('a.txt'), obj('b.txt')], total: 2, readme: '', header: '', write: false, provider: 'Local' } })
    await dir.open('/a', { refresh: true })
    const onSwitch = vi.fn()
    render(() => <Viewer path="/a/a.txt" writable={false} onSwitch={onSwitch} onClose={vi.fn()} />)
    const box = (await screen.findByRole('textbox')) as HTMLTextAreaElement
    expect(box.readOnly).toBe(true)
    swipe(box, 300, 100)
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith('/a/b.txt'))
  })

  it('a writable editor still keeps its swipes', async () => {
    api.fsList.mockResolvedValue({ code: 200, message: '', data: { content: [obj('a.txt'), obj('b.txt')], total: 2, readme: '', header: '', write: true, provider: 'Local' } })
    await dir.open('/a', { refresh: true })
    const onSwitch = vi.fn()
    render(() => <Viewer path="/a/a.txt" writable onSwitch={onSwitch} onClose={vi.fn()} />)
    swipe(await screen.findByRole('textbox'), 300, 100)
    await settle()
    expect(onSwitch).not.toHaveBeenCalled()
  })
})
