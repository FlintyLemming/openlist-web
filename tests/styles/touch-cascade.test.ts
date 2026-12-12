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

describe('the file page address row and toolbar on touch screens', () => {
  const BARS = `
    <div class="fp" id="fp">
      <div class="bar1" id="bar1">
        <button class="btn icon-btn nb" id="menu"></button><button class="btn icon-btn nb" id="up"></button>
        <div class="path" id="path"><button class="path-tap" id="pathtap">downloads</button><input class="input path-input" id="pathin"></div>
        <div class="search" id="search"><input placeholder="搜索"><button class="search-opt" id="sopt">在目录中搜索</button></div>
      </div>
      <div class="fp-tools" id="tools"><div class="bar2">
        <button class="btn primary" id="upload">上传</button><button class="btn" id="new">新增</button>
        <span class="sp"></span>
        <div class="seg" id="seg"><button class="seg-item seg-icon" id="segicon"></button></div>
        <button class="btn icon-btn" id="more"></button>
      </div></div>
      <div class="selbar"><button class="btn" id="selbtn">全选</button><button class="btn icon-btn ghost" id="selclose"></button></div>
      <div class="drawer"><div class="ti" id="dti">全部文件</div></div>
    </div>`
  const ids = ['menu', 'up', 'path', 'search', 'upload', 'new', 'more']
  const style = (id: string) => getComputedStyle(document.getElementById(id)!)

  it('gives every phone control a compact 36px height inside 44px/42px bars and prevents path-input overflow', () => {
    load(phone, BARS)
    expect(ids.map((id) => style(id).height)).toEqual(ids.map(() => '36px'))
    for (const id of ['menu', 'up', 'more', 'selclose']) {
      expect({ w: style(id).width, h: style(id).height, minW: style(id).minWidth }, id).toEqual({ w: '36px', h: '36px', minW: '36px' })
    }
    expect(style('fp').getPropertyValue('--h-addr').trim()).toBe('44px')
    expect(style('fp').getPropertyValue('--h-tool').trim()).toBe('42px')
    expect(style('pathin').minHeight).toBe('0px')
    expect(style('pathin').height).toBe('100%')
  })

  it('unifies mobile control labels at 14px while keeping 16px on typed inputs against iOS zoom', () => {
    load(phone, BARS)
    expect(['path', 'pathtap', 'upload', 'new', 'selbtn', 'dti', 'sopt'].map((id) => style(id).fontSize)).toEqual([
      '14px', '14px', '14px', '14px', '14px', '14px', '14px',
    ])
    expect(getComputedStyle(document.querySelector('#search input')!).fontSize).toBe('16px')
    expect(style('pathin').fontSize).toBe('16px')
  })

  it('unifies coarse-pointer tablet address row and toolbar controls (including view seg) at 36px', () => {
    load(tablet, BARS)
    expect(ids.map((id) => style(id).height)).toEqual(ids.map(() => '36px'))
    for (const id of ['menu', 'up', 'more']) {
      expect({ w: style(id).width, h: style(id).height, minW: style(id).minWidth }, id).toEqual({ w: '36px', h: '36px', minW: '36px' })
    }
    expect(style('segicon').height).toBe('34px') // + 2px .seg border = 36px
    expect(style('segicon').width).toBe('36px')
  })

  it('leaves desktop controls at 28px and 13px', () => {
    load(desktop, BARS)
    for (const id of ids) expect(style(id).height, id).toMatch(/^(var\(--h-ctl\)|28px)$/)
    expect(['path', 'upload', 'new'].map((id) => style(id).fontSize)).toEqual(['13px', '13px', '13px'])
  })
})
