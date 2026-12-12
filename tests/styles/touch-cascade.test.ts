import { afterEach, describe, expect, it } from 'vitest'
import { appSheets, asDevice, type Device } from './sheets'

const desktop: Device = { hover: 'hover', pointer: 'fine', width: 1280 }
/** A laptop with a touch screen: it hovers and has a fine pointer, yet its touches get the touch behaviour. */
const touchLaptop = desktop
const tablet: Device = { hover: 'none', pointer: 'coarse', width: 1024 }
const phone: Device = { hover: 'none', pointer: 'coarse', width: 375 }

/** The app's sheets, as `d` applies them, and `html` to style. */
function load(d: Device, html: string) {
  const style = document.createElement('style')
  style.textContent = appSheets()
    .map((css) => asDevice(css, d))
    .join('\n')
  document.head.append(style)
  document.body.innerHTML = html
}
afterEach(() => {
  document.head.querySelectorAll('style').forEach((s) => s.remove())
  document.body.innerHTML = ''
})

const ROWS = (selecting: boolean) => `
  <div class="ft${selecting ? ' selecting' : ''}"><div class="ft-row"><div class="ft-c ft-ck"><input type="checkbox" class="ck" id="row"></div></div></div>
  <div class="fg${selecting ? ' selecting' : ''}"><div class="fg-tile"><span class="fg-ck"><input type="checkbox" class="ck" id="tile"></span></div></div>`
const shown = () => ['row', 'tile'].map((id) => getComputedStyle(document.getElementById(id)!).visibility)

describe('check boxes in touch multi-select (spec §8.4: 长按进入多选模式（勾选框常显）)', () => {
  it('stay visible on every row and tile while selecting, also on a touch screen that hovers', () => {
    load(touchLaptop, ROWS(true))
    expect(shown()).toEqual(['visible', 'visible'])
  })

  it('outside the mode a mouse desktop hides both until hover; a phone shows list rows only and hides tile corner boxes until selecting or checked', () => {
    load(desktop, ROWS(false))
    expect(shown()).toEqual(['hidden', 'hidden'])
    document.head.querySelectorAll('style').forEach((s) => s.remove())
    load(phone, ROWS(false))
    expect(shown()).toEqual(['visible', 'hidden'])
    document.getElementById('tile')!.setAttribute('checked', '')
    expect(shown()).toEqual(['visible', 'visible'])
    document.head.querySelectorAll('style').forEach((s) => s.remove())
    load(phone, ROWS(true))
    expect(shown()).toEqual(['visible', 'visible'])
  })
})

describe('the status-bar pager on a coarse pointer', () => {
  const PAGER = '<div class="stat"><span class="pager"><button class="btn icon-btn ghost" id="prev"></button></span></div><button class="btn icon-btn" id="other"></button>'
  const box = (id: string) => {
    const s = getComputedStyle(document.getElementById(id)!)
    return { width: s.width, height: s.height, minWidth: s.minWidth }
  }

  for (const [name, d] of [['tablet', tablet], ['phone', phone]] as const)
    it(`keeps its 22px buttons on a ${name} (no 40px minimum width left over), while other icon buttons grow to 40px`, () => {
      load(d, PAGER)
      const prev = box('prev')
      expect([prev.width, prev.height]).toEqual(['22px', '22px'])
      expect(parseFloat(prev.minWidth) || 0).toBeLessThanOrEqual(22) // min-width wins over width in layout
      expect(box('other')).toEqual({ width: '40px', height: '40px', minWidth: '40px' })
    })
})

describe('the file page address row and toolbar on a phone', () => {
  const BARS = `
    <div class="fp">
      <div class="bar1">
        <button class="btn nb" id="menu"></button><button class="btn nb" id="up"></button>
        <div class="path" id="path"><button class="path-tap">downloads</button></div>
        <div class="search" id="search"><input placeholder="搜索"></div>
      </div>
      <div class="fp-tools"><div class="bar2">
        <button class="btn primary" id="upload">上传</button><button class="btn" id="new">新增</button>
        <span class="sp"></span><button class="btn icon-btn" id="more"></button>
      </div></div>
    </div>`
  const ids = ['menu', 'up', 'path', 'search', 'upload', 'new', 'more']
  const style = (id: string) => getComputedStyle(document.getElementById(id)!)

  it('gives every control the same 40px height', () => {
    load(phone, BARS)
    expect(ids.map((id) => style(id).height)).toEqual(ids.map(() => '40px'))
  })

  it('gives the address and the text buttons one 14px label size, while the search field keeps 16px against iOS zoom', () => {
    load(phone, BARS)
    expect(['path', 'upload', 'new'].map((id) => style(id).fontSize)).toEqual(['14px', '14px', '14px'])
    expect(getComputedStyle(document.querySelector('#search input')!).fontSize).toBe('16px')
  })

  it('leaves a tablet toolbar as it was', () => {
    load(tablet, BARS)
    expect(style('upload').height).toBe('36px')
  })
})
