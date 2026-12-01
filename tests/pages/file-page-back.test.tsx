import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

// F19 / F25: Back (the phone's back gesture, the mouse back button, Alt+←) while a dialog is open.
const api = vi.hoisted(() => ({ fsList: vi.fn(), fsGet: vi.fn(), fsDirs: vi.fn(), fsRemove: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => ({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }),
  can: () => true,
  token: () => 'tok',
}))

import { FilePage } from '~/pages/files/FilePage'
import { initRouter } from '~/state/router'
import { closeMenu } from '~/ui/Menu'

const file = (name: string): Obj => ({ name, size: 5, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: 4 })
const names = ['a.txt', 'b.txt', 'c.txt']
/** A details look-up held back until the test lets it answer. */
let held: ((v: unknown) => void) | null = null
let hold = false
const gotOf = (p: string) => ({
  code: 200,
  message: '',
  data: { ...file(p.slice(p.lastIndexOf('/') + 1)), is_dir: !p.endsWith('.txt'), raw_url: 'http://h/p/x', readme: '', header: '', provider: 'Local', related: null },
})

beforeAll(async () => {
  await Promise.all([import('~/pages/viewer/Viewer'), import('~/pages/viewer/TextView')])
}, 60_000)
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  api.fsList.mockImplementation(async ({ path: p }: { path: string }) => {
    const content = p === '/' ? [{ ...file('a'), is_dir: true }, file('root.txt')] : names.map(file)
    return { code: 200, message: '', data: { content, total: content.length, readme: '', header: '', write: true, provider: 'Local' } }
  })
  api.fsDirs.mockResolvedValue({ code: 200, message: '', data: [] })
  api.fsRemove.mockResolvedValue({ code: 200, message: '', data: null })
  hold = false
  held = null
  api.fsGet.mockImplementation((p: string) => (hold ? new Promise((r) => (held = () => r(gotOf(p)))) : Promise.resolve(gotOf(p))))
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode('text').buffer })))
  history.replaceState(null, '', '/')
  history.pushState(null, '', '/a') // so Back has somewhere to go from the folder too
  initRouter('/')
})
afterEach(() => {
  cleanup()
  closeMenu()
  document.querySelectorAll('.scrim').forEach((s) => s.parentElement?.remove())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const selected = () => [...document.querySelectorAll('.ft [role="row"][aria-selected="true"]')].map((r) => r.textContent?.match(/^\S+\.txt/)?.[0])
const viewerOn = async (name: string) => waitFor(() => expect(document.querySelector('.vw-name')?.textContent).toBe(name))
const closed = () => waitFor(() => expect(document.querySelector('.vw')).toBeNull())
const details = () => screen.queryByRole('dialog', { name: '详细信息' })
/** Waits for the browser's popstate, then one more task so the handlers' promise work finishes. */
const popped = () => new Promise<void>((resolve) => window.addEventListener('popstate', () => setTimeout(resolve, 0), { once: true }))
function watchErrors() {
  const errors: unknown[] = []
  const onError = (e: ErrorEvent) => errors.push(e.error ?? e.message)
  window.addEventListener('error', onError)
  return { errors, stop: () => window.removeEventListener('error', onError) }
}
async function openDetailsOn(name: string) {
  render(() => <FilePage />)
  fireEvent.dblClick(await screen.findByText('a.txt'))
  await viewerOn('a.txt')
  if (name !== 'a.txt') {
    fireEvent.keyDown(document.querySelector('.vw')!, { key: 'ArrowRight' })
    await viewerOn(name)
  }
  await screen.findByRole('textbox') // the file's view is up
  fireEvent.click(within(document.querySelector<HTMLElement>('.vw-bar')!).getByRole('button', { name: '更多' }))
  fireEvent.click(within(screen.getByRole('menu')).getByText('详细信息'))
  expect(details()).not.toBeNull()
}

describe('Back with 详细信息 open over the viewer (F19)', () => {
  it('closes the viewer without an error, lands on the file shown last, and later closes still land', async () => {
    const w = watchErrors()
    try {
      await openDetailsOn('b.txt')
      await waitFor(() => expect(document.querySelectorAll('.dtl dt').length).toBeGreaterThan(0))
      history.back()
      await closed()
      expect(location.pathname).toBe('/a')
      expect(w.errors).toEqual([])
      expect(selected()).toEqual(['b.txt'])
      // The landing still works for the next viewer (nothing was left half-updated).
      fireEvent.dblClick(screen.getByText('c.txt'))
      await viewerOn('c.txt')
      fireEvent.keyDown(document.querySelector('.vw')!, { key: 'Escape' })
      await closed()
      expect(selected()).toEqual(['c.txt'])
      expect(w.errors).toEqual([])
    } finally {
      w.stop()
    }
  })

  it('a details look-up that answers after Back changes nothing and throws nothing', async () => {
    const w = watchErrors()
    try {
      render(() => <FilePage />)
      fireEvent.dblClick(await screen.findByText('a.txt'))
      await viewerOn('a.txt')
      await screen.findByRole('textbox')
      hold = true
      fireEvent.click(within(document.querySelector<HTMLElement>('.vw-bar')!).getByRole('button', { name: '更多' }))
      fireEvent.click(within(screen.getByRole('menu')).getByText('详细信息'))
      await waitFor(() => expect(held).not.toBeNull())
      history.back()
      await closed()
      held!(undefined)
      await new Promise((r) => setTimeout(r, 20))
      expect(w.errors).toEqual([])
      expect(selected()).toEqual(['a.txt'])
    } finally {
      w.stop()
    }
  })
})

describe('dialogs close on Back, as menus do (F25)', () => {
  it('Back over 详细信息 takes the dialog away with the viewer', async () => {
    await openDetailsOn('a.txt')
    history.back()
    await closed()
    await waitFor(() => expect(details()).toBeNull())
  })

  it('a delete confirm dismissed by Back deletes nothing and is gone from the folder Back went to', async () => {
    render(() => <FilePage />)
    fireEvent.click(await screen.findByText('a.txt'))
    fireEvent.keyDown(document.querySelector('.ft')!, { key: 'Delete' })
    expect(await screen.findByRole('dialog', { name: '删除' })).toBeTruthy()
    history.back()
    await screen.findByText('root.txt')
    expect(location.pathname).toBe('/')
    expect(screen.queryByRole('dialog', { name: '删除' })).toBeNull()
    expect(api.fsRemove).not.toHaveBeenCalled()
  })

  it("keeps the unsaved-edits question that Back itself asks: 取消 stays on the file, 放弃修改 leaves it", async () => {
    render(() => <FilePage />)
    fireEvent.dblClick(await screen.findByText('a.txt'))
    await viewerOn('a.txt')
    const box = (await screen.findByRole('textbox')) as HTMLTextAreaElement
    await waitFor(() => expect(box.value).toBe('text'))
    fireEvent.input(box, { target: { value: 'text, edited' } })
    history.back()
    await popped()
    const ask = await screen.findByRole('dialog', { name: '放弃修改？' })
    await new Promise((r) => setTimeout(r, 20))
    expect(ask.isConnected).toBe(true) // not cancelled by the very Back that opened it
    fireEvent.click(within(ask).getByRole('button', { name: '取消' }))
    await waitFor(() => expect(location.pathname).toBe('/a/a.txt'))
    expect(document.querySelector('.vw')).not.toBeNull()
    expect(box.value).toBe('text, edited')
    history.back()
    await popped()
    fireEvent.click(within(await screen.findByRole('dialog', { name: '放弃修改？' })).getByRole('button', { name: '放弃修改' }))
    await closed()
    expect(location.pathname).toBe('/a')
  })
})
