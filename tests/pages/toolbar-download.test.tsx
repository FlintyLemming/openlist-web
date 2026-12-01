import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const state = vi.hoisted(() => ({ pkgOn: true }))
const api = vi.hoisted(() => ({ fsList: vi.fn() }))
const lazy = vi.hoisted(() => ({ packageSelection: vi.fn(async () => {}), offlineHere: vi.fn(async () => {}) }))
const fops = vi.hoisted(() => ({ download: vi.fn(async () => {}) }))

vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  can: () => true,
  permBit: () => true,
  settingBool: (k: string) => (k === 'package_download' ? state.pkgOn : false),
}))
vi.mock('~/pages/files/lazyOps', async (orig) => ({ ...(await orig<object>()), ...lazy }))
vi.mock('~/pages/files/fileOps', async (orig) => ({
  ...(await orig<typeof import('~/pages/files/fileOps')>()),
  download: fops.download,
}))

import { Toolbar } from '~/pages/files/Toolbar'
import { dir } from '~/state/files'
import { initRouter } from '~/state/router'
import { dispatchSel } from '~/state/selection'
import { initViewport } from '~/state/viewport'
import { closeMenu } from '~/ui/Menu'
import { useNarrow } from '../viewport'

const obj = (name: string, is_dir = false): Obj => ({
  name, size: 5, is_dir, modified: '', created: '', sign: '', thumb: '', type: 0,
})

beforeEach(async () => {
  vi.clearAllMocks()
  state.pkgOn = true
  history.replaceState(null, '', '/a')
  initRouter('/')
  api.fsList.mockResolvedValue({
    code: 200, message: '', data: { content: [obj('f.txt'), obj('d', true)], total: 2, readme: '', header: '', write: true, provider: 'Local' },
  })
  await dir.open('/a', { refresh: true })
})

afterEach(() => {
  cleanup()
  closeMenu()
  dispatchSel({ t: 'clear' })
  initViewport(undefined)
})

describe('Toolbar download and offline entries', () => {
  it('新增 ▾ has 离线下载到此处… after a separator', () => {
    render(() => <Toolbar open={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '新增' }))
    const menu = screen.getByRole('menu')
    const items = [...menu.children].map((el) => (el.getAttribute('role') === 'separator' ? '|' : el.textContent?.trim()))
    expect(items).toEqual(['新建文件夹', '新建文本文件', '|', '离线下载到此处…'])
    fireEvent.click(screen.getByRole('menuitem', { name: '离线下载到此处…' }))
    expect(lazy.offlineHere).toHaveBeenCalledTimes(1)
  })

  it('下载 packs a folder or several items, and downloads a single file directly', () => {
    render(() => <Toolbar open={vi.fn()} />)
    const dl = () => screen.getByRole('button', { name: '下载' }) as HTMLButtonElement

    dispatchSel({ t: 'click', name: 'd' })
    expect(dl().disabled).toBe(false)
    fireEvent.click(dl())
    expect(lazy.packageSelection).toHaveBeenCalledTimes(1)
    expect(fops.download).not.toHaveBeenCalled()

    dispatchSel({ t: 'toggle', name: 'f.txt' })
    expect(dl().disabled).toBe(false)
    fireEvent.click(dl())
    expect(lazy.packageSelection).toHaveBeenCalledTimes(2)

    dispatchSel({ t: 'click', name: 'f.txt' })
    expect(dl().disabled).toBe(false)
    fireEvent.click(dl())
    expect(fops.download).toHaveBeenCalledTimes(1)
    expect(lazy.packageSelection).toHaveBeenCalledTimes(2)
  })

  it('package_download off: 下载 stays greyed for a folder', () => {
    state.pkgOn = false
    render(() => <Toolbar open={vi.fn()} />)
    dispatchSel({ t: 'click', name: 'd' })
    expect((screen.getByRole('button', { name: '下载' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('phone ⋯ sheet also routes 下载 to packageSelection for a folder', () => {
    useNarrow()
    render(() => <Toolbar open={vi.fn()} />)
    dispatchSel({ t: 'click', name: 'd' })
    fireEvent.click(screen.getByRole('button', { name: '更多' }))
    const dl = screen.getByRole('menuitem', { name: '下载' })
    expect(dl.getAttribute('aria-disabled')).toBeNull()
    fireEvent.click(dl)
    expect(lazy.packageSelection).toHaveBeenCalledTimes(1)
  })
})
