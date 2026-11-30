import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const api = vi.hoisted(() => ({ fsList: vi.fn(), fsGet: vi.fn(), fsDirs: vi.fn(), fsMkdir: vi.fn() }))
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
let names: string[] = []

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  names = ['x.txt', 'y.txt']
  api.fsList.mockImplementation(async () => {
    const content = names.map((n) => (n.endsWith('.txt') ? file(n) : { ...file(n), is_dir: true }))
    return { code: 200, message: '', data: { content, total: content.length, readme: '', header: '', write: true, provider: 'Local' } }
  })
  api.fsDirs.mockResolvedValue({ code: 200, message: '', data: [] })
  api.fsGet.mockResolvedValue({ code: 200, message: '', data: { ...file('a'), is_dir: true, raw_url: '', readme: '', header: '', provider: 'Local', related: null } })
  api.fsMkdir.mockImplementation(async (p: string) => {
    names = [...names, p.slice(p.lastIndexOf('/') + 1)]
    return { code: 200, message: '', data: null }
  })
  history.replaceState(null, '', '/a')
  initRouter('/')
})
afterEach(() => {
  cleanup()
  closeMenu()
  vi.restoreAllMocks()
})

const list = () => document.querySelector<HTMLElement>('.ft')!
/** 新增 → 新建文件夹, clicked with a mouse while nothing has focus (a page just opened): the menu gives focus back to the page itself. */
async function newFolderDialog() {
  ;(document.activeElement as HTMLElement | null)?.blur()
  fireEvent.click(screen.getByRole('button', { name: '新增' }))
  fireEvent.click(screen.getByText('新建文件夹'))
  return waitFor(() => screen.getByRole('dialog', { name: '新建文件夹' }))
}

describe('a dialog opened from a toolbar menu hands focus to the file list (F2, Delete and the arrows work at once)', () => {
  it('after Esc', async () => {
    render(() => <FilePage />)
    await screen.findByText('x.txt')
    fireEvent.keyDown((await newFolderDialog()).querySelector('input')!, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(list()))
    expect(api.fsMkdir).not.toHaveBeenCalled()
  })

  it('after creating the folder, with the new folder selected', async () => {
    render(() => <FilePage />)
    await screen.findByText('x.txt')
    const input = (await newFolderDialog()).querySelector('input')!
    fireEvent.input(input, { target: { value: 'nf' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await screen.findByText('nf')
    await waitFor(() => expect(document.activeElement).toBe(list()))
    await waitFor(() => expect(document.querySelector('.ft-row.sel')?.textContent).toContain('nf'))
  })
})
