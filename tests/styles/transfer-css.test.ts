import { afterEach, describe, expect, it } from 'vitest'
import { appSheets, asDevice, type Device } from './sheets'

const desktop: Device = { hover: 'hover', pointer: 'fine', width: 1280 }

afterEach(() => {
  document.head.querySelectorAll('style').forEach((s) => s.remove())
  document.body.innerHTML = ''
})

describe('transfer page CSS cascade', () => {
  it('.bar2.tr-bar overrides .bar2 height: 100% with var(--h-tool) and flex-shrink: 0', () => {
    const style = document.createElement('style')
    style.textContent = appSheets()
      .map((css) => asDevice(css, desktop))
      .join('\n')
    document.head.append(style)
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
})
