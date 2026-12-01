import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData, Obj } from '~/api/types'
import type { ViewerSource } from '~/pages/viewer/source'

const mocks = vi.hoisted(() => ({
  saveLink: vi.fn(),
  copyLines: vi.fn(),
}))

vi.mock('~/pages/files/fileOps', async (orig) => ({
  ...(await orig<object>()),
  saveLink: (...a: unknown[]) => mocks.saveLink(...a),
  copyLines: (...a: unknown[]) => mocks.copyLines(...a),
}))

import { Viewer } from '~/pages/viewer/Viewer'
import { closeMenu } from '~/ui/Menu'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const F = (name: string): Obj => ({
  name,
  size: 5,
  is_dir: false,
  modified: '2026-12-01T00:00:00Z',
  created: '2026-12-01T00:00:00Z',
  sign: '',
  thumb: '',
  type: 4,
})
const G = (name: string): FsGetData => ({ ...F(name), raw_url: '', readme: '', header: '', provider: 'unknown', related: null })

beforeAll(async () => {
  await import('~/pages/viewer/TextView')
})

beforeEach(() => {
  mocks.saveLink.mockReset()
  mocks.copyLines.mockReset()
})

afterEach(() => {
  cleanup()
  closeMenu()
})

describe('Viewer with custom ViewerSource', () => {
  it('reads from the source, hides edit and details, downloads via source.link, and steps with →', async () => {
    const items = [F('a.txt'), F('b.txt')]
    const get = vi.fn(async (p: string) => ok(G(p.slice(1))))
    const bytes = vi.fn(async () => new TextEncoder().encode('hello').buffer)
    const link = vi.fn((p: string) => `http://h/sd/S${p}?pwd=c`)
    const source: ViewerSource = {
      get,
      bytes,
      link,
      listing: () => items,
      listed: (p) => items.find((x) => x.name === p.slice(1)),
      writable: false,
      details: false,
      paged: false,
    }

    const [path, setPath] = createSignal('/a.txt')
    const onSwitch = vi.fn((next: string) => setPath(next))
    render(() => <Viewer path={path()} writable={true} source={source} onSwitch={onSwitch} onClose={vi.fn()} />)

    const box = (await screen.findByDisplayValue('hello')) as HTMLTextAreaElement
    expect(box.readOnly).toBe(true)
    expect(screen.queryByRole('button', { name: '编辑' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '更多' }))
    expect(screen.getByRole('menu')).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: '详细信息' })).toBeNull()
    closeMenu()

    fireEvent.click(screen.getByRole('button', { name: '下载' }))
    expect(mocks.saveLink).toHaveBeenCalledWith('http://h/sd/S/a.txt?pwd=c', 'a.txt')

    const dlg = screen.getByRole('dialog')
    fireEvent.keyDown(dlg, { key: 'ArrowRight' })
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith('/b.txt'))
    await waitFor(() => expect(get).toHaveBeenLastCalledWith('/b.txt', expect.any(AbortSignal)))
  })
})
