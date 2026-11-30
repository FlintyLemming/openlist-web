import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData, Obj } from '~/api/types'

const api = vi.hoisted(() => ({ fsGet: vi.fn(), fsList: vi.fn(), fsPutText: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
const settings = vi.hoisted(() => ({ map: {} as Record<string, string> }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  setting: (k: string) => settings.map[k] ?? '',
  me: () => ({ base_path: '/' }),
  token: () => 'tok',
}))

import { dir } from '~/state/files'
import { Viewer } from '~/pages/viewer/Viewer'

const obj = (name: string, type = 0, is_dir = false): Obj => ({ name, size: 5, is_dir, modified: '', created: '', sign: 'sg', thumb: '', type })
const got = (name: string, type: number): FsGetData => ({
  ...obj(name, type), raw_url: `http://h/p/a/${encodeURIComponent(name)}?sign=sg`, readme: '', header: '', provider: 'Local', related: null,
})
const typeOf = (name: string) => (/\.(txt|md)$/.test(name) ? 4 : /\.mp4$/.test(name) ? 2 : /\.mp3$/.test(name) ? 3 : 0)

async function listing(objs: Obj[]) {
  api.fsList.mockResolvedValue({ code: 200, message: '', data: { content: objs, total: objs.length, readme: '', header: '', write: true, provider: 'Local' } })
  await dir.open('/a', { refresh: true })
}

/** Renders the viewer on `path`; `follow` makes ←/→ actually show the neighbour, as the file page does. */
function show(path: string, o: { edit?: boolean; follow?: boolean } = {}) {
  const [p, setP] = createSignal(path)
  const onSwitch = vi.fn((to: string) => o.follow && setP(to))
  const onClose = vi.fn()
  render(() => <Viewer path={p()} edit={o.edit} writable onSwitch={onSwitch} onClose={onClose} />)
  return { onSwitch, onClose, root: () => screen.getByRole('dialog') }
}

beforeEach(async () => {
  settings.map = {}
  api.fsGet.mockImplementation(async (p: string) => {
    const name = p.slice(p.lastIndexOf('/') + 1)
    return { code: 200, message: '', data: got(name, typeOf(name)) }
  })
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode('hello').buffer })))
  await listing([])
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Viewer keys', () => {
  it('steps to the neighbouring files with ← and →, skipping folders', async () => {
    await listing([obj('a.txt', 4), obj('sub', 1, true), obj('b.txt', 4), obj('c.bin')])
    const { onSwitch, root } = show('/a/b.txt')
    expect(screen.getByText('2 / 3')).toBeTruthy()
    fireEvent.keyDown(root(), { key: 'ArrowRight' })
    await waitFor(() => expect(onSwitch).toHaveBeenLastCalledWith('/a/c.bin'))
    fireEvent.keyDown(root(), { key: 'ArrowLeft' })
    await waitFor(() => expect(onSwitch).toHaveBeenLastCalledWith('/a/a.txt'))
  })

  it('leaves ← → to the editor while typing', async () => {
    await listing([obj('a.txt', 4), obj('b.txt', 4)])
    const { onSwitch } = show('/a/a.txt')
    const area = await screen.findByRole('textbox')
    fireEvent.keyDown(area, { key: 'ArrowRight' })
    await Promise.resolve()
    expect(onSwitch).not.toHaveBeenCalled()
  })

  it('leaves the editor on Esc without closing; the next Esc closes', async () => {
    const { onClose, root } = show('/a/n.txt', { edit: true })
    const area = await screen.findByRole('textbox')
    await waitFor(() => expect(document.activeElement).toBe(area))
    fireEvent.keyDown(area, { key: 'Escape' })
    await Promise.resolve()
    expect(onClose).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(root())
    fireEvent.keyDown(root(), { key: 'Escape' })
    await waitFor(() => expect(onClose).toHaveBeenCalledWith(true))
  })

  it('keeps the keys in the viewer when the side arrow that had focus goes away', async () => {
    await listing([obj('a.txt', 4), obj('b.txt', 4)])
    const { onSwitch, root } = show('/a/a.txt', { follow: true })
    const next = screen.getByRole('button', { name: '下一个' })
    next.focus()
    fireEvent.click(next)
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith('/a/b.txt'))
    await waitFor(() => expect(screen.queryByRole('button', { name: '下一个' })).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(root()))
  })

  it('keeps the keys in the viewer when a button inside a view goes away', async () => {
    api.fsGet.mockResolvedValue({ code: 200, message: '', data: { ...got('big.log', 4), size: 3 * 1024 * 1024 } })
    const { onClose, root } = show('/a/big.log')
    const agree = await screen.findByRole('button', { name: '仍要打开' })
    agree.focus()
    fireEvent.click(agree)
    await screen.findByRole('textbox')
    await waitFor(() => expect(document.activeElement).toBe(root()))
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await waitFor(() => expect(onClose).toHaveBeenCalledWith(true))
  })
})

describe('Viewer views', () => {
  it('shows a placeholder for video and audio until they get players', async () => {
    show('/a/v.mp4')
    expect(await screen.findByText('视频和音频播放将在后续版本提供')).toBeTruthy()
    cleanup()
    show('/a/s.mp3')
    expect(await screen.findByText('视频和音频播放将在后续版本提供')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: '下载' }).length).toBeGreaterThan(1) // top bar and panel
  })

  it('fills the custom preview template, and offers a choice when there are several', async () => {
    settings.map.iframe_previews = '{"docx":{"Microsoft":"https://v/?src=$e_url","Google":"https://g/?u=$e_url&n=$name"}}'
    show('/a/r x.docx')
    const raw = encodeURIComponent('http://h/p/a/r%20x.docx?sign=sg')
    await waitFor(() => expect(document.querySelector('iframe')?.getAttribute('src')).toBe(`https://v/?src=${raw}`))
    const pick = screen.getByRole('combobox') as HTMLSelectElement
    expect([...pick.options].map((x) => x.text)).toEqual(['用 Microsoft 预览', '用 Google 预览'])
    fireEvent.change(pick, { target: { value: '1' } })
    await waitFor(() => expect(document.querySelector('iframe')?.getAttribute('src')).toBe(`https://g/?u=${raw}&n=r%20x.docx`))
  })

  it('offers the built-in view next to a custom preview, and no choice for a single custom preview', async () => {
    settings.map.iframe_previews = '{"pdf":{"PDF.js":"https://p/?f=$e_url"},"docx":{"Microsoft":"https://v/?src=$e_url"}}'
    show('/a/b.pdf')
    const pick = (await screen.findByRole('combobox')) as HTMLSelectElement
    expect([...pick.options].map((x) => x.text)).toEqual(['内置预览', '用 PDF.js 预览'])
    cleanup()
    show('/a/r.docx')
    await waitFor(() => expect(document.querySelector('iframe')?.getAttribute('src')).toContain('https://v/?src='))
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('shows why a file could not be loaded, with a retry', async () => {
    api.fsGet.mockResolvedValueOnce({ code: 500, message: 'object not found', data: null })
    show('/a/gone.txt')
    expect(await screen.findByText('object not found')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByRole('textbox')).toBeTruthy()
  })
})
