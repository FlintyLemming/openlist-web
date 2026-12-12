import { afterEach, describe, expect, it } from 'vitest'
import { appSheets, asDevice, type Device } from './sheets'

const desktop: Device = { hover: 'hover', pointer: 'fine', width: 1280 }
const phone: Device = { hover: 'none', pointer: 'coarse', width: 360 }

afterEach(() => {
  document.head.querySelectorAll('style').forEach((s) => s.remove())
  document.body.innerHTML = ''
})

function mountSheets(device: Device) {
  const style = document.createElement('style')
  style.textContent = appSheets()
    .map((css) => asDevice(css, device))
    .join('\n')
  document.head.append(style)
}

describe('transfer, auth, and share CSS cascade', () => {
  it('.bar2.tr-bar overrides .bar2 height: 100% with var(--h-tool) and flex-shrink: 0 on desktop', () => {
    mountSheets(desktop)
    document.body.innerHTML = `
      <div class="tr">
        <section class="tr-main">
          <div class="bar2 tr-bar" id="bar"></div>
          <div class="fv" id="table"></div>
        </section>
      </div>`

    const bar = getComputedStyle(document.getElementById('bar')!)
    expect(bar.height).not.toBe('100%')
    expect(bar.height).toMatch(/^(var\(--h-tool\)|42px)$/)
    expect(bar.flexShrink).toBe('0')
  })

  it('wraps .bar2.tr-bar into two aligned rows on phone without clipping ⋯', () => {
    mountSheets(phone)
    document.body.innerHTML = `
      <div class="bar2 tr-bar" id="bar">
        <button class="btn primary" id="add">New download</button>
        <span class="sp"></span>
        <div class="seg" id="seg"><button class="seg-item">All</button></div>
        <button class="btn icon-btn" id="more">...</button>
      </div>
      <div class="tt-row" id="row"></div>
      <span class="tt-stat-err" id="err"></span>`

    const bar = getComputedStyle(document.getElementById('bar')!)
    expect(bar.height).toBe('auto')
    expect(bar.flexWrap).toBe('wrap')
    expect(bar.paddingTop).toBe('6px')
    expect(bar.paddingBottom).toBe('6px')

    const seg = getComputedStyle(document.getElementById('seg')!)
    expect(seg.order).toBe('3')
    expect(seg.minWidth).toBe('0px')
    expect(seg.overflowX).toBe('auto')

    const add = getComputedStyle(document.getElementById('add')!)
    const more = getComputedStyle(document.getElementById('more')!)
    expect(add.height).toBe('36px')
    expect(more.height).toBe('36px')
    expect(more.marginLeft).toBe('auto')

    expect(getComputedStyle(document.getElementById('row')!).cursor).toBe('pointer')
    const err = getComputedStyle(document.getElementById('err')!)
    expect(err.minWidth).toBe('0px')
    expect(err.overflow).toBe('hidden')
    expect(err.textOverflow).toBe('ellipsis')
  })

  it('prevents auth card overflow on 360px and sizes touch targets in auth and share sheets', () => {
    mountSheets(phone)
    document.body.innerHTML = `
      <div class="auth-page" id="ap">
        <div class="auth-card" id="ac">
          <a class="auth-guest" id="ag">Guest</a>
        </div>
      </div>
      <a class="topbar-logo shp-home" id="sh"></a>
      <div class="shr-inline" id="si"></div>
      <div class="shp-single" id="ss"><div class="shp-card-acts"><button class="btn" id="sb">Download</button></div></div>`

    const ap = getComputedStyle(document.getElementById('ap')!)
    expect(ap.gridTemplateColumns).toMatch(/^minmax\(0(px)?, 1fr\)$/)
    const ac = getComputedStyle(document.getElementById('ac')!)
    expect(ac.width).toBe('min(360px, 100%)')
    expect(getComputedStyle(document.getElementById('ag')!).minHeight).toBe('36px')

    const sh = getComputedStyle(document.getElementById('sh')!)
    expect(sh.minWidth).toBe('40px')
    expect(sh.minHeight).toBe('40px')
    expect(getComputedStyle(document.getElementById('si')!).flexWrap).toBe('wrap')
    expect(getComputedStyle(document.getElementById('ss')!).overflow).toBe('auto')
    expect(getComputedStyle(document.getElementById('sb')!).height).toBe('38px')
  })
})
