import { afterEach, describe, expect, it } from 'vitest'
import { NARROW_QUERY } from '~/state/viewport'
import { appSheets, asDevice, readSheet, statements, type Device } from './sheets'

const PHASE3_SHEETS = ['manage.css', 'manage-forms.css'] as const
const ALLOWED_MEDIA = new Set([NARROW_QUERY, `${NARROW_QUERY} and (pointer: coarse)`])

const DESKTOP: Device = { width: 1280, hover: 'hover', pointer: 'fine' }
const PHONE: Device = { width: 375, hover: 'none', pointer: 'coarse' }

function mountDeviceCss(d: Device) {
  const style = document.createElement('style')
  style.setAttribute('data-phase3-test', '')
  style.textContent = asDevice(appSheets().join('\n'), d)
  document.head.append(style)
}

afterEach(() => {
  document.head.querySelectorAll('style[data-phase3-test]').forEach((el) => el.remove())
  document.body.innerHTML = ''
})

describe('Phase 3 style sheets (manage.css, manage-forms.css)', () => {
  it('only use NARROW_QUERY or NARROW_QUERY + pointer: coarse for @media rules', () => {
    const bad: string[] = []
    for (const f of PHASE3_SHEETS) {
      for (const [prelude] of statements(readSheet(f))) {
        if (!prelude.startsWith('@media')) continue
        const q = prelude.slice(6).trim()
        if (!ALLOWED_MEDIA.has(q)) bad.push(`${f}: @media ${q}`)
      }
    }
    expect(bad).toEqual([])
  })

  it('never hard-code colours (#, rgb, hsl) or use transform, animation, or transition', () => {
    const bad: string[] = []
    for (const f of PHASE3_SHEETS) {
      const css = readSheet(f)
      for (const [lit] of css.matchAll(/#[0-9a-f]{3,8}\b|\brgba?\([^)]*\)|\bhsla?\([^)]*\)/gi)) bad.push(`${f}: color ${lit}`)
      for (const [prop] of css.matchAll(/\b(transform|animation|transition)\s*:/gi)) bad.push(`${f}: ${prop}`)
    }
    expect(bad).toEqual([])
  })

  it('never set min-width over 300px', () => {
    const bad: string[] = []
    for (const f of PHASE3_SHEETS) {
      for (const [, val] of readSheet(f).matchAll(/\bmin-width\s*:\s*(\d+(?:\.\d+)?)px/gi)) {
        if (Number(val) > 300) bad.push(`${f}: min-width ${val}px`)
      }
    }
    expect(bad).toEqual([])
  })

  it('hides .mg-nav-mobile on desktop and shows .mg-side', () => {
    mountDeviceCss(DESKTOP)
    document.body.innerHTML = `
      <div class="mg">
        <aside class="side mg-side" id="side"></aside>
        <section class="mg-main">
          <div class="mg-nav-mobile" id="mnav"></div>
        </section>
      </div>
    `
    expect(getComputedStyle(document.getElementById('side')!).display).not.toBe('none')
    expect(getComputedStyle(document.getElementById('mnav')!).display).toBe('none')
  })

  it('applies phone + coarse-pointer cascade rules for textarea, table wrap, nav swap, sticky bar, grids, and touch targets', () => {
    mountDeviceCss(PHONE)
    document.body.innerHTML = `
      <div class="mg">
        <aside class="side mg-side" id="side"></aside>
        <section class="mg-main">
          <div class="mg-nav-mobile" id="mnav"><div class="select"><select id="msel"></select></div></div>
          <div class="mg-table-wrap" id="twrap">
            <table class="mg-table"><tbody><tr><td class="mg-act-cell" id="actcell"><div class="mg-sh-acts"><button class="btn">编辑</button></div></td></tr></tbody></table>
          </div>
          <textarea class="mg-textarea" id="ta"></textarea>
          <div class="mg-fgrid" id="fgrid"></div>
          <div class="mg-u-pgrid" id="pgrid"></div>
          <div class="mg-bk-grid" id="bkgrid"></div>
          <div class="mg-m-row" id="mrow"></div>
          <div class="mg-m-foot" id="mfoot"></div>
          <table class="mg-s3-tbl" id="s3tbl"><thead id="s3head"><tr></tr></thead><tbody><tr id="s3row"><td id="s3td"></td></tr></tbody></table>
          <div class="mg-dp-opt" id="dpopt"></div>
          <button class="mg-set-dep-btn" id="depbtn"></button>
          <div class="mg-sticky-bar" id="sticky"><button class="btn" id="sbtn"></button></div>
        </section>
      </div>
    `

    expect(getComputedStyle(document.getElementById('ta')!).fontSize).toBe('16px')
    expect(getComputedStyle(document.getElementById('twrap')!).overflowX).toBe('auto')
    expect(getComputedStyle(document.getElementById('side')!).display).toBe('none')
    expect(getComputedStyle(document.getElementById('mnav')!).display).not.toBe('none')
    expect(getComputedStyle(document.getElementById('sticky')!).flexWrap).toBe('wrap')

    // Multi-column grids and rows collapse to single column on narrow screens
    expect(getComputedStyle(document.getElementById('fgrid')!).gridTemplateColumns).toBe('minmax(0px, 1fr)')
    expect(getComputedStyle(document.getElementById('pgrid')!).gridTemplateColumns).toBe('minmax(0px, 1fr)')
    expect(getComputedStyle(document.getElementById('bkgrid')!).gridTemplateColumns).toBe('minmax(0px, 1fr)')
    expect(getComputedStyle(document.getElementById('mrow')!).flexDirection).toBe('column')
    expect(getComputedStyle(document.getElementById('mfoot')!).flexDirection).toBe('column')
    expect(getComputedStyle(document.getElementById('s3head')!).display).toBe('none')
    expect(getComputedStyle(document.getElementById('s3row')!).display).toBe('block')
    expect(getComputedStyle(document.getElementById('s3td')!).display).toBe('block')

    // Action cell is never clipped by default td max-width
    expect(getComputedStyle(document.getElementById('actcell')!).overflow).toBe('visible')
    expect(getComputedStyle(document.getElementById('actcell')!).maxWidth).toBe('none')

    // Touch-friendly interactive targets >= 36px on coarse pointer
    for (const id of ['msel', 'dpopt', 'depbtn', 'sbtn']) {
      expect(parseFloat(getComputedStyle(document.getElementById(id)!).minHeight), id).toBeGreaterThanOrEqual(36)
    }
  })

  it('applies mobile card layout, touch targets, dialog/form layouts, and spacing on phone + coarse pointer', () => {
    mountDeviceCss(PHONE)
    document.body.innerHTML = `
      <div class="mg">
        <section class="mg-main">
          <div class="mg-nav-mobile" id="mnav"></div>
          <div class="mg-head"><button class="btn" id="hbtn">返回</button></div>
          <div class="mg-card">
            <p class="mg-muted" id="carddesc">desc</p>
            <div class="mg-acts">
              <button class="btn" id="abtn">保存</button>
              <span class="mg-muted" id="acthint">hint</span>
            </div>
            <div class="mg-row"><button class="btn" id="rbtn">浏览</button></div>
            <ul class="mg-list"><li class="mg-item" id="itemli"><button class="btn" id="itembtn">删除</button></li></ul>
            <div class="mg-tok-row"><code class="mg-code mg-tok-val" id="tokval">tok</code></div>
            <div class="mg-s3-bar"><button class="btn" id="s3barbtn">生成</button></div>
            <div class="mg-s3-head"><button class="btn" id="s3hbtn">添加</button></div>
            <table class="mg-s3-tbl"><tbody><tr><td><button class="btn" id="s3tbtn">删除</button></td></tr></tbody></table>
            <div class="mg-idx-head-row"><button class="btn" id="idxbtn">选目录</button></div>
            <ul class="mg-ab-links"><li><a class="mg-link" id="ablink" href="#">Repo</a></li></ul>
          </div>
          <div class="mg-table-wrap">
            <table class="mg-table">
              <thead id="mthead"><tr><th>A</th></tr></thead>
              <tbody>
                <tr id="mtr">
                  <td data-label="路径" id="mtd" class="mg-u-perms">/a/b/c</td>
                  <td class="mg-act-cell"><div class="mg-sh-acts" id="shacts"><button class="btn" id="shbtn">编辑</button></div></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="mg-m-users" id="musers"><label class="check" id="muserchk"><span>very-long-user</span></label></div>
          <div class="mg-u-pgrp" id="upgrp"><label class="check" id="upchk"><span>perm</span></label></div>
          <div class="mg-sticky-bar" id="sticky"></div>
        </section>
      </div>
    `

    // Wide tables switch to card layout on narrow screens
    expect(getComputedStyle(document.getElementById('mthead')!).display).toBe('none')
    expect(getComputedStyle(document.getElementById('mtr')!).flexDirection).toBe('column')
    expect(getComputedStyle(document.getElementById('mtd')!).display).toBe('grid')
    expect(getComputedStyle(document.getElementById('mtd')!).whiteSpace).toBe('normal')
    expect(getComputedStyle(document.getElementById('mtd')!).maxWidth).toBe('none')
    expect(getComputedStyle(document.getElementById('shacts')!).flexWrap).toBe('wrap')
    expect(getComputedStyle(document.getElementById('shacts')!).gap).toBe('6px')

    // Selector typo fixed: .mg-item .btn gets 36px, not .mg-item itself
    expect(getComputedStyle(document.getElementById('itemli')!).minHeight).not.toBe('36px')
    for (const id of ['hbtn', 'abtn', 'rbtn', 'itembtn', 'shbtn', 's3barbtn', 's3hbtn', 's3tbtn', 'idxbtn', 'upchk', 'ablink']) {
      expect(parseFloat(getComputedStyle(document.getElementById(id)!).minHeight), id).toBeGreaterThanOrEqual(36)
    }

    // Dialog & form layout fixes
    expect(getComputedStyle(document.getElementById('musers')!).gridTemplateColumns).toBe('minmax(0px, 1fr)')
    expect(getComputedStyle(document.getElementById('muserchk')!).overflow).toBe('hidden')
    expect(getComputedStyle(document.getElementById('upgrp')!).gap).toBe('8px')
    expect(getComputedStyle(document.getElementById('tokval')!).flexBasis).toBe('100%')
    expect(getComputedStyle(document.getElementById('sticky')!).marginLeft).toBe('-12px')
    expect(getComputedStyle(document.getElementById('sticky')!).marginRight).toBe('-12px')

    // Spacing polish
    expect(getComputedStyle(document.getElementById('mnav')!).padding).toBe('8px')
    expect(getComputedStyle(document.getElementById('acthint')!).marginTop).toBe('0px')
    expect(getComputedStyle(document.getElementById('carddesc')!).marginBottom).toBe('10px')
  })
})
