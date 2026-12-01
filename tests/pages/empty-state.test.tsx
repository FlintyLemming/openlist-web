import { cleanup, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('~/state/session', async (orig) => ({ ...(await orig<object>()), can: () => false, isAdmin: () => false }))

import { EmptyState } from '~/pages/files/EmptyState'
import { appSheets, statements } from '../styles/sheets'

afterEach(cleanup)

describe('the empty-folder state (spec §8.6: 灰色空文件夹插图)', () => {
  it('shows a large grey line drawing of a folder, not the coloured file-type icon', () => {
    render(() => <EmptyState kind="empty" />)
    expect(screen.getByText('这个文件夹是空的')).toBeTruthy()
    const art = document.querySelector<SVGElement>('.empty svg')!
    expect(art.classList.contains('empty-art')).toBe(true)
    expect(art.getAttribute('aria-hidden')).toBe('true')
    expect(Number(art.getAttribute('width'))).toBeGreaterThanOrEqual(64)
    expect(art.outerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i) // drawn in currentColor
    expect(art.getAttribute('stroke')).toBe('currentColor')
    expect(art.getAttribute('fill')).toBe('none')
    expect(document.querySelector('.empty .ficon')).toBeNull()
  })

  it('its grey is the theme’s --off token, so dark mode gets its own', () => {
    const rule = appSheets()
      .flatMap((css) => statements(css))
      .find(([sel]) => sel === '.empty-art')
    expect(rule?.[1]).toMatch(/(^|;|\s)color:\s*var\(--off\);/)
  })

  it('“no storage” keeps its storage icon', () => {
    render(() => <EmptyState kind="no-storage" />)
    expect(document.querySelector('.empty .ficon')).not.toBeNull()
    expect(document.querySelector('.empty-art')).toBeNull()
  })
})
