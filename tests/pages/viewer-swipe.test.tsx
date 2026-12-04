import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData, Obj } from '~/api/types'

const api = vi.hoisted(() => ({ fsGet: vi.fn(), fsList: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('~/state/session', async (orig) => ({ ...(await orig<object>()), setting: () => '', me: () => ({ base_path: '/' }), token: () => 'tok' }))

import { noSwipe } from '~/pages/viewer/gestures'
import { Viewer } from '~/pages/viewer/Viewer'
import { dir } from '~/state/files'
import { initViewport } from '~/state/viewport'
import { closeMenu } from '~/ui/Menu'
import { useNarrow } from '../viewport'

const typeOf = (n: string) => (/\.txt$/.test(n) ? 4 : /\.jpg$/.test(n) ? 5 : 0)
const obj = (name: string): Obj => ({ name, size: 5, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: typeOf(name) })
const got = (name: string): FsGetData => ({ ...obj(name), raw_url: `http://h/p/a/${name}`, readme: '', header: '', provider: 'Local', related: null })

async function show(names: string[], at: string) {
  api.fsList.mockResolvedValue({ code: 200, message: '', data: { content: names.map(obj), total: names.length, readme: '', header: '', write: true, provider: 'Local' } })
  await dir.open('/a', { refresh: true })
  const onSwitch = vi.fn()
  render(() => <Viewer path={`/a/${at}`} writable onSwitch={onSwitch} onClose={vi.fn()} />)
  return { onSwitch, stage: () => document.querySelector('.vw-stage') as HTMLElement }
}

type P = { clientX: number; clientY: number }
const touchEvent = (type: string, touches: P[], changed: P[]) => {
  const e = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperties(e, { touches: { value: touches }, changedTouches: { value: changed } })
  return e
}
/** One finger from `x0` to `x1` (the y wobbles 10px), on `el`. */
const swipe = (el: Element, x0: number, x1: number, fingers = 1) => {
  const start = { clientX: x0, clientY: 100 }
  el.dispatchEvent(touchEvent('touchstart', Array(fingers).fill(start), [start]))
  const end = { clientX: x1, clientY: 110 }
  el.dispatchEvent(touchEvent('touchend', [], [end]))
}
const settle = () => new Promise((r) => setTimeout(r, 20))

beforeEach(() => {
  api.fsGet.mockImplementation(async (p: string) => ({ code: 200, message: '', data: got(p.slice(p.lastIndexOf('/') + 1)) }))
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode('hello').buffer })))
})
afterEach(() => {
  cleanup()
  closeMenu()
  initViewport(undefined)
  document.body.innerHTML = '' // the synthetic stages of the noSwipe tests
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('noSwipe: touches that belong to something else', () => {
  const stage = () => {
    const s = document.createElement('div')
    document.body.append(s)
    return s
  }
  it('text fields, a pannable image and the audio player', () => {
    const s = stage()
    s.innerHTML = '<textarea></textarea><div class="vw-img grab"><img></div><div class="vw-img"><img id="fit"></div><audio controls></audio>'
    expect(noSwipe(s.querySelector('textarea')!, { clientY: 0 }, s)).toBe(true)
    expect(noSwipe(s.querySelector('.grab img')!, { clientY: 0 }, s)).toBe(true)
    expect(noSwipe(s.querySelector('#fit')!, { clientY: 0 }, s)).toBe(false)
    expect(noSwipe(s.querySelector('audio')!, { clientY: 0 }, s)).toBe(true)
  })

  it("a video's top and bottom 80px control bands block swipe, not its middle picture", () => {
    const s = stage()
    s.innerHTML = '<video controls></video>'
    const v = s.querySelector('video')!
    vi.spyOn(v, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 500, left: 0, right: 300, width: 300, height: 500 } as DOMRect)
    expect(noSwipe(v, { clientY: 40 }, s)).toBe(true)
    expect(noSwipe(v, { clientY: 430 }, s)).toBe(true)
    expect(noSwipe(v, { clientY: 200 }, s)).toBe(false)
  })

  it('anything that scrolls sideways (a wide table in a document)', () => {
    const s = stage()
    s.innerHTML = '<div class="wide" style="overflow-x: auto"><span>cell</span></div><div class="fits" style="overflow-x: auto"><span>x</span></div>'
    const wide = s.querySelector<HTMLElement>('.wide')!
    Object.defineProperties(wide, { scrollWidth: { value: 900 }, clientWidth: { value: 300 } })
    const fits = s.querySelector<HTMLElement>('.fits')!
    Object.defineProperties(fits, { scrollWidth: { value: 300 }, clientWidth: { value: 300 } })
    expect(noSwipe(wide.querySelector('span')!, { clientY: 0 }, s)).toBe(true)
    expect(noSwipe(fits.querySelector('span')!, { clientY: 0 }, s)).toBe(false)
  })
})

describe('Viewer swipe (spec §15)', () => {
  it('a swipe to the left shows the next file, to the right the previous one', async () => {
    const { onSwitch, stage } = await show(['a.bin', 'b.bin', 'c.bin'], 'b.bin')
    swipe(stage(), 300, 200)
    await waitFor(() => expect(onSwitch).toHaveBeenLastCalledWith('/a/c.bin'))
    swipe(stage(), 100, 200)
    await waitFor(() => expect(onSwitch).toHaveBeenLastCalledWith('/a/a.bin'))
    expect(onSwitch).toHaveBeenCalledTimes(2)
  })

  it('short moves, two fingers and mouse drags switch nothing', async () => {
    const { onSwitch, stage } = await show(['a.bin', 'b.bin', 'c.bin'], 'b.bin')
    swipe(stage(), 300, 260)
    swipe(stage(), 300, 100, 2)
    fireEvent.mouseDown(stage(), { clientX: 300, clientY: 100 })
    fireEvent.mouseMove(stage(), { clientX: 100, clientY: 100 })
    fireEvent.mouseUp(stage(), { clientX: 100, clientY: 100 })
    await settle()
    expect(onSwitch).not.toHaveBeenCalled()
  })

  it('a swipe that starts in the text editor stays there', async () => {
    const { onSwitch } = await show(['a.txt', 'b.txt'], 'a.txt')
    swipe(await screen.findByRole('textbox'), 300, 100)
    await settle()
    expect(onSwitch).not.toHaveBeenCalled()
  })

  it('an image that has been zoomed in to pan stays put; fitted, it swipes', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300)
    const { onSwitch } = await show(['a.jpg', 'b.jpg'], 'a.jpg')
    // The image is hidden until it loads, so it is looked up by its box rather than by role.
    const img = await waitFor(() => {
      const el = document.querySelector<HTMLImageElement>('.vw .vw-img img')
      if (!el) throw new Error('no image yet')
      return el
    })
    Object.defineProperties(img, { naturalWidth: { value: 800 }, naturalHeight: { value: 600 } })
    fireEvent.load(img)
    const zb = document.querySelector('[aria-label="放大"]')!
    const zoomIn = screen.getByRole('button', { name: '放大' })
    await waitFor(() => expect((zoomIn as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(zoomIn)
    expect(document.querySelector('.vw-img')!.classList.contains('grab')).toBe(true)
    swipe(img, 300, 100)
    await settle()
    expect(onSwitch).not.toHaveBeenCalled()
    fireEvent.dblClick(document.querySelector('.vw-img')!) // back to fitted
    expect(document.querySelector('.vw-img')!.classList.contains('grab')).toBe(false)
    swipe(img, 300, 100)
    await waitFor(() => expect(onSwitch).toHaveBeenLastCalledWith('/a/b.jpg'))
  })
})

describe('Viewer swipe guards', () => {
  it('a swipe away from unsaved edits asks first, as the arrow keys do', async () => {
    const { onSwitch, stage } = await show(['a.txt', 'b.txt'], 'a.txt')
    const box = (await screen.findByRole('textbox')) as HTMLTextAreaElement
    await waitFor(() => expect(box.value).toBe('hello'))
    fireEvent.input(box, { target: { value: 'hello, edited' } })
    swipe(stage(), 300, 100) // on the stage beside the panel, not in the editor
    expect(await screen.findByRole('dialog', { name: '放弃修改？' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    await settle()
    expect(onSwitch).not.toHaveBeenCalled()
  })

  it('a pinch-zoomed page pans with one finger: no switch', async () => {
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: { scale: 2 } })
    try {
      const { onSwitch, stage } = await show(['a.bin', 'b.bin', 'c.bin'], 'b.bin')
      swipe(stage(), 300, 100)
      await settle()
      expect(onSwitch).not.toHaveBeenCalled()
    } finally {
      delete (window as { visualViewport?: unknown }).visualViewport
    }
  })

  it('dragging the handles of a text selection is not a swipe', async () => {
    const { onSwitch, stage } = await show(['a.bin', 'b.bin', 'c.bin'], 'b.bin')
    const r = document.createRange()
    r.selectNodeContents(document.querySelector('.vw-bar')!)
    document.getSelection()!.removeAllRanges()
    document.getSelection()!.addRange(r)
    swipe(stage(), 300, 100)
    await settle()
    expect(onSwitch).not.toHaveBeenCalled()
    document.getSelection()!.removeAllRanges()
    swipe(stage(), 300, 100)
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith('/a/c.bin'))
  })

  it('a video in native fullscreen keeps its touches (Android: a swipe would replace it and leave fullscreen)', async () => {
    const { onSwitch, stage } = await show(['a.bin', 'b.bin', 'c.bin'], 'b.bin')
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => stage() })
    try {
      swipe(stage(), 300, 100)
      await settle()
      expect(onSwitch).not.toHaveBeenCalled()
    } finally {
      delete (document as { fullscreenElement?: unknown }).fullscreenElement
    }
    swipe(stage(), 300, 100)
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith('/a/c.bin'))
  })

  it('a video in iOS webkitDisplayingFullscreen keeps its touches too', async () => {
    const { onSwitch, stage } = await show(['a.bin', 'b.bin', 'c.bin'], 'b.bin')
    const v = document.createElement('video')
    Object.defineProperty(v, 'webkitDisplayingFullscreen', { configurable: true, value: true })
    stage().append(v)
    swipe(v, 300, 100)
    await settle()
    expect(onSwitch).not.toHaveBeenCalled()
    Object.defineProperty(v, 'webkitDisplayingFullscreen', { configurable: true, value: false })
    v.remove()
  })

  it('a second finger pinches instead of starting a second drag; the finger left drags on, and no other pointer moves the image', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300)
    await show(['a.jpg', 'b.jpg'], 'a.jpg')
    const img = await waitFor(() => {
      const el = document.querySelector<HTMLImageElement>('.vw .vw-img img')
      if (!el) throw new Error('no image yet')
      return el
    })
    Object.defineProperties(img, { naturalWidth: { value: 800 }, naturalHeight: { value: 600 } })
    fireEvent.load(img)
    const zoomIn = screen.getByRole('button', { name: '放大' })
    await waitFor(() => expect((zoomIn as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(zoomIn) // 0.625×: 500×375 in a 400×300 window, 50px of play each way across
    const pane = document.querySelector<HTMLElement>('.vw-img')!
    // The pan is the second translate (jsdom writes translate(x, 0px) as translate(x)).
    const at = () => {
      const m = /\) translate\((-?[\d.]+)px(?:, (-?[\d.]+)px)?\)/.exec(img.style.transform)!
      return [Number(m[1]), Number(m[2] ?? 0)]
    }
    const finger = (id: number, clientX: number) => ({ pointerId: id, pointerType: 'touch', button: 0, clientX, clientY: 150 })
    fireEvent.pointerDown(pane, finger(1, 200))
    fireEvent.pointerMove(pane, finger(1, 230))
    expect(at()).toEqual([30, 0])
    fireEvent.pointerMove(pane, { pointerId: 7, pointerType: 'mouse', clientX: 400, clientY: 150 }) // another pointer passing by
    expect(at()).toEqual([30, 0])
    fireEvent.pointerDown(pane, finger(2, 330)) // a second finger: a pinch, not a drag (F24)
    expect(pane.classList.contains('grabbing')).toBe(false)
    fireEvent.pointerUp(pane, finger(2, 330)) // lifted without moving: nothing zoomed, the first finger drags on
    expect(at()).toEqual([30, 0])
    expect(pane.classList.contains('grabbing')).toBe(true)
    fireEvent.pointerMove(pane, finger(1, 240))
    expect(at()).toEqual([40, 0])
    fireEvent.pointerUp(pane, finger(1, 240))
    expect(pane.classList.contains('grabbing')).toBe(false)
  })
})

describe('Viewer bar on a phone', () => {
  const bar = () => within(document.querySelector<HTMLElement>('.vw-bar')!) // the "no preview" card has its own buttons
  it('keeps its room for the name: 复制直链 and 下载 move into ⋯ as a bottom sheet, and TextView moves encoding there too', async () => {
    useNarrow()
    await show(['a.bin', 'b.bin'], 'a.bin')
    await waitFor(() => expect(screen.getByRole('button', { name: '更多' })).toBeTruthy())
    expect(bar().queryByRole('button', { name: '复制直链' })).toBeNull()
    expect(bar().queryByRole('button', { name: '下载' })).toBeNull()
    await waitFor(() => expect(document.querySelector('.vw-wait')).toBeNull()) // the file's data is in
    fireEvent.click(screen.getByRole('button', { name: '更多' }))
    expect(screen.getByRole('menu').classList.contains('sheet')).toBe(true)
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['复制直链', '下载', '详细信息', '在新标签页打开'])

    cleanup()
    closeMenu()
    await show(['a.txt', 'b.txt'], 'a.txt')
    await screen.findByRole('textbox')
    expect(bar().queryByRole('combobox', { name: '编码' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '更多' }))
    expect(screen.getByRole('menu').classList.contains('sheet')).toBe(true)
    expect(screen.getAllByRole('menuitemradio').map((m) => m.textContent)).toContain('编码: UTF-8')
  })

  it('an image keeps 旋转 but leaves zooming to two fingers and a double tap', async () => {
    useNarrow()
    await show(['a.jpg', 'b.jpg'], 'a.jpg')
    await waitFor(() => expect(bar().getByRole('button', { name: '旋转' })).toBeTruthy())
    expect(bar().queryByRole('button', { name: '放大' })).toBeNull()
    expect(bar().queryByRole('button', { name: '缩小' })).toBeNull()
  })

  it('a desktop bar keeps both buttons and its short menu', async () => {
    await show(['a.bin', 'b.bin'], 'a.bin')
    expect(bar().getByRole('button', { name: '复制直链' })).toBeTruthy()
    await waitFor(() => expect(document.querySelector('.vw-wait')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: '更多' }))
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['详细信息', '在新标签页打开'])
  })
})
