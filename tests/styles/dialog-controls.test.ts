import { afterEach, describe, expect, it } from 'vitest'
import { appSheets, asDevice, type Device } from './sheets'

// F46: spec §6.2 — 按钮、输入框 28px（对话框里 30px）; the mockup's dialog buttons are at least 76px wide.
const desktop: Device = { hover: 'hover', pointer: 'fine', width: 1280 }
const tablet: Device = { hover: 'none', pointer: 'coarse', width: 1024 }
const phone: Device = { hover: 'none', pointer: 'coarse', width: 375 }

function load(d: Device) {
  const style = document.createElement('style')
  style.textContent = appSheets()
    .map((css) => asDevice(css, d))
    .join('\n')
  document.head.append(style)
  document.body.innerHTML = `
    <div class="dlg">
      <div class="dlg-head"><span>T</span><button class="btn icon-btn ghost" id="close"></button></div>
      <div class="dlg-body">
        <input class="input" id="in">
        <input class="input mono" id="mono">
        <span class="select"><select id="sel"></select></span>
        <button class="btn" id="pick">选择…</button>
      </div>
      <div class="dlg-foot"><button class="btn" id="cancel">取消</button><button class="btn primary" id="ok">确定</button></div>
    </div>
    <div class="bar2"><button class="btn" id="tool">上传</button><input class="input" id="search"></div>`
}
const css = (id: string) => getComputedStyle(document.getElementById(id)!)
afterEach(() => {
  document.head.querySelectorAll('style').forEach((s) => s.remove())
  document.body.innerHTML = ''
})

describe('controls inside dialogs (F46)', () => {
  it('buttons, fields and selects are 30px high; the footer buttons at least 76px wide', () => {
    load(desktop)
    for (const id of ['in', 'sel', 'pick', 'cancel', 'ok']) expect(css(id).height, id).toBe('30px')
    for (const id of ['cancel', 'ok']) expect(css(id).minWidth, id).toBe('76px')
  })

  it('outside dialogs they stay 28px; the dialog’s × keeps its own size', () => {
    load(desktop)
    for (const id of ['tool', 'search', 'close']) expect(css(id).height, id).not.toBe('30px')
  })

  it('a phone keeps its 16px field text (including .input.mono) and 36px touch controls, with 40px × in dialogs', () => {
    load(phone)
    expect(css('in').fontSize).toBe('16px')
    expect(css('mono').fontSize).toBe('16px')
    for (const id of ['in', 'mono', 'sel', 'pick', 'cancel', 'ok', 'tool', 'search']) expect(css(id).height, id).toBe('36px')
    expect(css('close').height).toBe('40px')
  })

  it('a coarse-pointer tablet / landscape viewport also keeps 16px field text (including .input.mono) and 36px controls', () => {
    load(tablet)
    expect(css('in').fontSize).toBe('16px')
    expect(css('mono').fontSize).toBe('16px')
    expect(css('in').height).toBe('36px')
  })
})
