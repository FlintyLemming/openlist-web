import { afterEach, describe, expect, it } from 'vitest'
import { appSheets, asDevice, type Device } from './sheets'

// F26: on a phone the upload panel spans the bottom of the screen; the full-window viewer must not sit under it.
const desktop: Device = { hover: 'hover', pointer: 'fine', width: 1280 }
const phone: Device = { hover: 'none', pointer: 'coarse', width: 375 }

function load(d: Device) {
  const style = document.createElement('style')
  style.textContent = appSheets()
    .map((css) => asDevice(css, d))
    .join('\n')
  document.head.append(style)
  document.body.innerHTML = '<div class="up-panel" id="up"></div><div class="vw" id="vw"><div class="vw-info"></div></div><div class="scrim" id="dlg"></div>'
}
const z = (id: string) => Number(getComputedStyle(document.getElementById(id)!).zIndex)
afterEach(() => {
  document.head.querySelectorAll('style').forEach((s) => s.remove())
  document.body.innerHTML = ''
})

describe('the viewer and the upload panel', () => {
  it('on a phone the viewer covers the panel (its info line and the video controls stay clear), under dialogs still', () => {
    load(phone)
    expect(z('vw')).toBeGreaterThan(z('up'))
    expect(z('vw')).toBeLessThan(z('dlg'))
  })

  it('on a desktop the panel, a corner box, stays on top as before', () => {
    load(desktop)
    expect(z('up')).toBeGreaterThan(z('vw'))
  })
})
