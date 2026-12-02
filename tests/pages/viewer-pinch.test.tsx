import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData } from '~/api/types'
import type { ViewCtx } from '~/pages/viewer/context'
import { ImageView } from '~/pages/viewer/ImageView'

// F24: two fingers pinch-zoom an image on a touch screen (0.1–10×); one finger still pans.
const data: FsGetData = {
  name: 'big.jpg', size: 5, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: 5, raw_url: 'http://h/d/big.jpg', readme: '', header: '', provider: 'Local', related: null,
}
function ctxOf(): ViewCtx {
  const tools = document.createElement('div')
  document.body.append(tools)
  return {
    path: '/a/big.jpg', folder: '/a', data, writable: () => false, edit: false, tools, bytes: vi.fn(), link: '', download: vi.fn(), copyLink: vi.fn(),
    iframes: [], showIframe: vi.fn(), listing: () => [], switchTo: vi.fn(), autoplay: false, setGuard: vi.fn(), onKey: vi.fn(),
  }
}

beforeEach(() => {
  // A phone: 375×500 for the image; the photo is 3000×4000, fitted at 0.125.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(375)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500)
})
afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

async function photo() {
  render(() => <ImageView ctx={ctxOf()} />)
  const img = screen.getByRole('img', { hidden: true }) as HTMLImageElement
  Object.defineProperties(img, { naturalWidth: { value: 3000 }, naturalHeight: { value: 4000 } })
  fireEvent.load(img)
  await waitFor(() => expect(img.style.transform).toContain('scale(0.125)'))
  const pane = document.querySelector<HTMLElement>('.vw-img')!
  const scale = () => Number(/scale\(([\d.]+)\)/.exec(img.style.transform)![1])
  const pan = () => {
    const m = /\) translate\((-?[\d.]+)px(?:, (-?[\d.]+)px)?\)/.exec(img.style.transform)!
    return [Number(m[1]), Number(m[2] ?? 0)]
  }
  return { img, pane, scale, pan }
}
const finger = (id: number, x: number, y = 250) => ({ pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: y })

describe('pinch zoom on a touch screen', () => {
  it('spreading two fingers zooms in by how far they spread, pinching them zooms out', async () => {
    const { pane, scale } = await photo()
    fireEvent.pointerDown(pane, finger(1, 150))
    fireEvent.pointerDown(pane, finger(2, 225))
    fireEvent.pointerMove(pane, finger(2, 375)) // 75px apart → 225px: ×3
    expect(scale()).toBeCloseTo(0.375, 3)
    fireEvent.pointerMove(pane, finger(2, 300)) // → 150px: back to ×2 of fitted
    expect(scale()).toBeCloseTo(0.25, 3)
    fireEvent.pointerUp(pane, finger(2, 300))
    fireEvent.pointerUp(pane, finger(1, 150))
  })

  it('stays within 0.1–10×', async () => {
    const { pane, scale } = await photo()
    fireEvent.pointerDown(pane, finger(1, 100))
    fireEvent.pointerDown(pane, finger(2, 101))
    fireEvent.pointerMove(pane, finger(2, 400))
    fireEvent.pointerMove(pane, finger(1, -2000))
    expect(scale()).toBe(10)
    fireEvent.pointerUp(pane, finger(1, -2000))
    fireEvent.pointerUp(pane, finger(2, 400))
    fireEvent.pointerDown(pane, finger(3, 0))
    fireEvent.pointerDown(pane, finger(4, 300))
    fireEvent.pointerMove(pane, finger(4, 1))
    expect(scale()).toBe(0.1)
  })

  it('once zoomed in, the finger left after a pinch pans the image, and a mouse never pinches', async () => {
    const { pane, scale, pan } = await photo()
    fireEvent.pointerDown(pane, finger(1, 150))
    fireEvent.pointerDown(pane, finger(2, 225))
    fireEvent.pointerMove(pane, finger(2, 450)) // ×4: 0.5, 1500×2000 in 375×500, room to pan
    fireEvent.pointerUp(pane, finger(2, 450))
    const [x0] = pan()
    fireEvent.pointerMove(pane, finger(1, 190))
    expect(pan()[0]).toBeCloseTo(x0! + 40, 3)
    expect(pane.classList.contains('grabbing')).toBe(true)
    fireEvent.pointerUp(pane, finger(1, 190))
    expect(pane.classList.contains('grabbing')).toBe(false)
    const s = scale()
    fireEvent.pointerDown(pane, { pointerId: 9, pointerType: 'mouse', button: 0, clientX: 100, clientY: 100 })
    fireEvent.pointerDown(pane, { pointerId: 10, pointerType: 'mouse', button: 0, clientX: 200, clientY: 100 })
    fireEvent.pointerMove(pane, { pointerId: 10, pointerType: 'mouse', button: 0, clientX: 300, clientY: 100 })
    expect(scale()).toBe(s)
  })

  it('single-finger double-tap toggles between 1:1 and fitted, and window blur clears stale touches', async () => {
    const { pane, scale } = await photo()
    expect(scale()).toBeCloseTo(0.125, 3)
    fireEvent.pointerDown(pane, finger(1, 180, 250))
    fireEvent.pointerUp(pane, finger(1, 180, 250))
    fireEvent.pointerDown(pane, finger(2, 185, 252))
    fireEvent.pointerUp(pane, finger(2, 185, 252))
    expect(scale()).toBeCloseTo(1, 3)
    fireEvent.pointerDown(pane, finger(3, 180, 250))
    fireEvent.pointerUp(pane, finger(3, 180, 250))
    fireEvent.pointerDown(pane, finger(4, 182, 250))
    fireEvent.pointerUp(pane, finger(4, 182, 250))
    expect(scale()).toBeCloseTo(0.125, 3)

    // A stale finger left down when the window blurs must not pair into a ghost pinch later.
    fireEvent.pointerDown(pane, finger(5, 100, 250))
    window.dispatchEvent(new Event('blur'))
    fireEvent.pointerDown(pane, finger(6, 200, 250))
    fireEvent.pointerMove(pane, finger(6, 350, 250))
    expect(scale()).toBeCloseTo(0.125, 3)
    fireEvent.pointerUp(pane, finger(6, 350, 250))
  })
})
