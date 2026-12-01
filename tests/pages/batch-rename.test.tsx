import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const api = vi.hoisted(() => ({ fsList: vi.fn(), fsRename: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
const refresh = vi.hoisted(() => vi.fn())
vi.mock('~/pages/files/ops', async (orig) => ({ ...(await orig<object>()), refreshDirs: refresh }))
const toast = vi.hoisted(() => ({ info: vi.fn(), success: vi.fn(), error: vi.fn() }))
vi.mock('~/ui/Toast', async (orig) => ({ ...(await orig<object>()), toast }))

import { runAction, type ActionCtx } from '~/pages/files/actions'

const obj = (name: string): Obj => ({ name, size: 1, is_dir: false, modified: '', created: '', sign: '', thumb: '', type: 0 })
const ctx = (names: string[], c: Partial<ActionCtx> = {}): ActionCtx => ({
  dir: '/a', selection: names.map(obj), write: true, can: () => true, clip: null, target: 'multi', ...c,
})
/** The folder as the server lists it now: every page, including names the page on screen has not loaded. */
let listed: string[] = []

beforeEach(() => {
  vi.clearAllMocks()
  listed = []
  api.fsList.mockImplementation(async () => ({
    code: 200, message: '', data: { content: listed.map(obj), total: listed.length, readme: '', header: '', write: true, provider: 'Local' },
  }))
  api.fsRename.mockResolvedValue({ code: 200, message: 'success', data: null })
})
afterEach(() => {
  // Close what a test left open: Esc resolves the dialog (and disposes it).
  for (const d of document.querySelectorAll('[role=dialog]')) fireEvent.keyDown(d, { key: 'Escape' })
  cleanup()
})

const dialog = () => waitFor(() => screen.getByRole('dialog', { name: '批量重命名' }))
const type = (label: string, value: string) => fireEvent.input(screen.getByLabelText(label), { target: { value } })
const okButton = () => screen.getByRole('button', { name: /^重命名 \d+ 项$/ })
async function sequence(start: number) {
  await dialog()
  fireEvent.click(screen.getByLabelText('按序号命名'))
  type('模板', '{n}{ext}')
  type('起始', String(start))
}

describe('batch rename never overwrites a file', () => {
  it('checks new names against a fresh, complete listing of the folder', async () => {
    listed = ['1.txt', '2.txt', '5.txt'] // 5.txt is on a page that was never loaded
    const run = runAction('batchRename', ctx(['1.txt', '2.txt']))
    await dialog()
    expect(api.fsList).toHaveBeenCalledWith({ path: '/a', password: '', page: 1, perPage: 0, refresh: true })
    type('查找', '1')
    type('替换为', '5')
    await waitFor(() => expect(document.querySelector('.rn-row.bad')?.textContent).toContain('5.txt'))
    expect((okButton() as HTMLButtonElement).disabled).toBe(true)
    fireEvent.keyDown(screen.getByLabelText('查找'), { key: 'Escape' })
    await run
    expect(api.fsRename).not.toHaveBeenCalled()
  })

  it('cannot run before that listing has arrived, and says why when it fails', async () => {
    let answer!: (v: unknown) => void
    api.fsList.mockReturnValue(new Promise((r) => (answer = r)))
    void runAction('batchRename', ctx(['1.txt', '2.txt']))
    await dialog()
    type('查找', '1')
    type('替换为', '9')
    expect((okButton() as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('dialog').textContent).toContain('正在核对文件夹中的名称')
    answer({ code: 500, message: 'storage busy', data: null })
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('storage busy'))
    expect((okButton() as HTMLButtonElement).disabled).toBe(true)
  })

  it('runs a shift chain (1,2,3 → 2,3,4) one rename at a time, from its end', async () => {
    listed = ['1.txt', '2.txt', '3.txt']
    const run = runAction('batchRename', ctx(['1.txt', '2.txt', '3.txt']))
    await sequence(2)
    await waitFor(() => expect((okButton() as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(okButton())
    await run
    expect(api.fsRename.mock.calls).toEqual([
      ['/a/3.txt', '4.txt'],
      ['/a/2.txt', '3.txt'],
      ['/a/1.txt', '2.txt'],
    ])
    expect(refresh).toHaveBeenCalledWith(['/a'], { gone: [] })
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('blocks names that swap places', async () => {
    listed = ['1.txt', '2.txt']
    void runAction('batchRename', ctx(['2.txt', '1.txt'])) // descending sort
    await sequence(1)
    await waitFor(() => expect(document.querySelectorAll('.rn-row.bad')).toHaveLength(2))
    expect((okButton() as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('dialog').textContent).toContain('名称互换')
  })

  it('stops at the first refusal and says how many were renamed', async () => {
    listed = ['1.txt', '2.txt', '3.txt']
    api.fsRename.mockResolvedValueOnce({ code: 200, message: 'success', data: null })
    api.fsRename.mockResolvedValueOnce({ code: 403, message: 'file [3.txt] exists', data: null })
    const run = runAction('batchRename', ctx(['1.txt', '2.txt', '3.txt']))
    await sequence(2)
    await waitFor(() => expect((okButton() as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(okButton())
    await run
    expect(api.fsRename).toHaveBeenCalledTimes(2)
    expect(toast.error).toHaveBeenCalledWith('已重命名 1 / 3 项，随后停止：file [3.txt] exists')
    expect(refresh).toHaveBeenCalledWith(['/a'], { gone: [] })
  })
})

/**
 * A folder on storage that ignores letter case (Windows, many cloud drives): /fs/rename with overwrite off looks the new
 * name up first, finds the file itself under IMG_1.jpg and refuses it as taken. `refuse` fails the renames it names.
 */
function caseInsensitive(names: string[], refuse: (from: string, to: string) => string | null = () => null) {
  listed = [...names]
  api.fsRename.mockImplementation(async (path: string, name: string) => {
    const from = path.slice(path.lastIndexOf('/') + 1)
    const why = refuse(from, name)
    if (why) return { code: 500, message: why, data: null }
    if (listed.some((n) => n.toLowerCase() === name.toLowerCase())) return { code: 403, message: `file [${name}] exists`, data: null }
    listed = listed.map((n) => (n === from ? name : n))
    return { code: 200, message: 'success', data: null }
  })
}

async function lowerCaseJpg(names: string[]) {
  const run = runAction('batchRename', ctx(names))
  await dialog()
  type('查找', '.JPG')
  type('替换为', '.jpg')
  await waitFor(() => expect((okButton() as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(okButton())
  await run
}

const TMP = /^IMG_1\.olw-tmp-[0-9a-z]{6}\.JPG$/

describe('a change of letter case only', () => {
  it('goes through a temporary name, one rename at a time, never over a file', async () => {
    caseInsensitive(['IMG_1.JPG', 'IMG_2.JPG', 'notes.txt'])
    await lowerCaseJpg(['IMG_1.JPG', 'IMG_2.JPG'])
    expect(listed).toEqual(['IMG_1.jpg', 'IMG_2.jpg', 'notes.txt'])
    const calls = api.fsRename.mock.calls as [string, string][]
    expect(calls).toHaveLength(4)
    const tmp = calls[0]![1]
    expect(calls[0]![0]).toBe('/a/IMG_1.JPG')
    expect(tmp).toMatch(TMP)
    expect(calls[1]).toEqual([`/a/${tmp}`, 'IMG_1.jpg'])
    expect(calls[2]![0]).toBe('/a/IMG_2.JPG')
    expect(calls[3]).toEqual([`/a/${calls[2]![1]}`, 'IMG_2.jpg'])
    expect(toast.error).not.toHaveBeenCalled()
    expect(refresh).toHaveBeenCalledWith(['/a'], { gone: [] })
  })

  it('a refused second step renames the file back and says why', async () => {
    caseInsensitive(['IMG_1.JPG'], (_, to) => (to === 'IMG_1.jpg' ? 'storage busy' : null))
    await lowerCaseJpg(['IMG_1.JPG'])
    expect(listed).toEqual(['IMG_1.JPG'])
    const calls = api.fsRename.mock.calls as [string, string][]
    const tmp = calls[0]![1]
    expect(calls).toEqual([['/a/IMG_1.JPG', tmp], [`/a/${tmp}`, 'IMG_1.jpg'], [`/a/${tmp}`, 'IMG_1.JPG']])
    expect(toast.error).toHaveBeenCalledWith('storage busy')
    expect(refresh).not.toHaveBeenCalled() // nothing changed
  })

  it('when renaming back fails too, says which name the file was left with', async () => {
    caseInsensitive(['IMG_1.JPG'], (from, to) => (to === 'IMG_1.jpg' || (to === 'IMG_1.JPG' && from !== to) ? 'storage busy' : null))
    await lowerCaseJpg(['IMG_1.JPG'])
    const tmp = (api.fsRename.mock.calls[0] as [string, string])[1]
    expect(listed).toEqual([tmp])
    expect(api.fsRename).toHaveBeenCalledTimes(3)
    expect(toast.error).toHaveBeenCalledWith(`storage busy（它现在名为 ${tmp}）`)
    expect(refresh).toHaveBeenCalledWith(['/a'], { gone: [] }) // the folder did change
  })

  it('the temporary name is none of the folder’s names, ignoring case', async () => {
    // Tags come from Math.random: 0.5 → 'i00000' (taken, in another case), 0.25 → '900000'.
    caseInsensitive(['IMG_1.JPG', 'img_1.OLW-TMP-I00000.jpg'])
    const run = runAction('batchRename', ctx(['IMG_1.JPG']))
    await dialog()
    type('查找', '.JPG')
    type('替换为', '.jpg')
    await waitFor(() => expect((okButton() as HTMLButtonElement).disabled).toBe(false))
    const tags = [0.5, 0.25]
    const random = vi.spyOn(Math, 'random').mockImplementation(() => tags.shift() ?? 0.75)
    fireEvent.click(okButton())
    await run
    random.mockRestore()
    expect((api.fsRename.mock.calls[0] as [string, string])[1]).toBe('IMG_1.olw-tmp-900000.JPG')
    expect(listed).toEqual(['IMG_1.jpg', 'img_1.OLW-TMP-I00000.jpg'])
  })
})
