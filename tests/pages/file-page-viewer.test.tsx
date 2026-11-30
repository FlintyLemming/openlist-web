import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const api = vi.hoisted(() => ({ fsList: vi.fn(), fsGet: vi.fn(), fsDirs: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => ({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }),
  can: () => true,
  token: () => 'tok',
}))

import { FilePage } from '~/pages/files/FilePage'
import { initRouter } from '~/state/router'

const file = (name: string): Obj => ({ name, size: 5, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: 4 })
const names = ['a.txt', 'b.txt', 'c.txt']

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  api.fsList.mockResolvedValue({
    code: 200, message: '', data: { content: names.map(file), total: names.length, readme: '', header: '', write: true, provider: 'Local' },
  })
  api.fsDirs.mockResolvedValue({ code: 200, message: '', data: [] })
  api.fsGet.mockImplementation(async (p: string) => ({
    code: 200,
    message: '',
    data: { ...file(p.slice(p.lastIndexOf('/') + 1)), is_dir: p === '/a', raw_url: 'http://h/p/x', readme: '', header: '', provider: 'Local', related: null },
  }))
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode('text').buffer })))
  history.replaceState(null, '', '/a')
  initRouter('/')
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const row = (name: string) => screen.getByText(name).closest('[role="row"]') as HTMLElement
const selected = () => [...document.querySelectorAll('.ft [role="row"][aria-selected="true"]')].map((r) => r.textContent?.match(/^\S+\.txt/)?.[0])
const viewerOn = async (name: string) => waitFor(() => expect(document.querySelector('.vw-name')?.textContent).toBe(name))
const closed = () => waitFor(() => expect(document.querySelector('.vw')).toBeNull())

describe('FilePage with the viewer', () => {
  it('lands on the file shown last when the viewer closes, with that file selected and in view', async () => {
    render(() => <FilePage />)
    fireEvent.dblClick(await screen.findByText('a.txt'))
    await viewerOn('a.txt')
    expect(location.pathname).toBe('/a/a.txt')
    fireEvent.keyDown(document.querySelector('.vw')!, { key: 'ArrowRight' })
    await viewerOn('b.txt')
    expect(location.pathname).toBe('/a/b.txt')
    fireEvent.keyDown(document.querySelector('.vw')!, { key: 'Escape' })
    await closed()
    expect(location.pathname).toBe('/a')
    expect(selected()).toEqual(['b.txt'])
    expect(document.activeElement?.classList.contains('ft')).toBe(true)
  })

  it('keeps the selection when the file opened is the one it closes on', async () => {
    render(() => <FilePage />)
    fireEvent.click(await screen.findByText('a.txt'))
    fireEvent.click(row('c.txt'), { ctrlKey: true }) // a and c selected, the cursor on c
    fireEvent.keyDown(document.querySelector('.ft')!, { key: 'Enter' })
    await viewerOn('c.txt')
    fireEvent.keyDown(document.querySelector('.vw')!, { key: 'Escape' })
    await closed()
    expect(selected()).toEqual(['a.txt', 'c.txt'])
  })
})
