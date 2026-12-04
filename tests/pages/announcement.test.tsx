import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  setting: (k: string) => (k === 'announcement' ? 'Welcome to the OpenList project! For the latest updates, visit our repository.' : ''),
}))

import { Announcement } from '~/pages/files/Announcement'
import { initViewport } from '~/state/viewport'
import { useNarrow } from '../viewport'

// jsdom lays nothing out: the text is as tall as the test says.
let tall = 90
beforeEach(() => {
  localStorage.clear()
  tall = 90
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => tall)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => 43)
})
afterEach(() => {
  cleanup()
  initViewport(undefined)
  vi.restoreAllMocks()
})

const toggle = () => screen.queryByRole('button', { name: '展开或收起公告' })
const box = () => document.querySelector('.ann')!

describe('Announcement', () => {
  it('on a phone shows its first lines, and a chevron beside × shows the rest and hides it again', async () => {
    useNarrow()
    render(() => <Announcement />)
    expect(box().classList.contains('clip')).toBe(true)
    await waitFor(() => expect(toggle()).not.toBeNull())
    expect(toggle()!.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle()!)
    expect(box().classList.contains('clip')).toBe(false)
    expect(toggle()!.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(toggle()!)
    expect(box().classList.contains('clip')).toBe(true)
  })

  it('a link reached with Tab in the hidden lines shows them', () => {
    useNarrow()
    render(() => <Announcement />)
    expect(box().classList.contains('clip')).toBe(true)
    fireEvent.focusIn(box())
    expect(box().classList.contains('clip')).toBe(false)
  })

  it('has no chevron when the whole text fits in those lines', async () => {
    useNarrow()
    tall = 43
    render(() => <Announcement />)
    await new Promise((r) => setTimeout(r, 0))
    expect(toggle()).toBeNull()
  })

  it('is shown whole, without the chevron, on a wide screen', async () => {
    render(() => <Announcement />)
    await new Promise((r) => setTimeout(r, 0))
    expect(box().classList.contains('clip')).toBe(false)
    expect(toggle()).toBeNull()
  })

  it('× still closes it for good', () => {
    useNarrow()
    render(() => <Announcement />)
    fireEvent.click(screen.getByRole('button', { name: '关闭' }))
    expect(document.querySelector('.ann')).toBeNull()
    cleanup()
    render(() => <Announcement />)
    expect(document.querySelector('.ann')).toBeNull()
  })
})
