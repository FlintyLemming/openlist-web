import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const api = vi.hoisted(() => ({
  fsMkdir: vi.fn(), fsMove: vi.fn(), fsCopy: vi.fn(), fsRemove: vi.fn(), fsRename: vi.fn(),
  fsDecompress: vi.fn(), fsPutText: vi.fn(), fsRemoveEmptyDirs: vi.fn(),
}))
vi.mock('~/api/fs', () => ({ ...api, fsList: vi.fn(), fsGet: vi.fn(), fsDirs: vi.fn() }))
const task = vi.hoisted(() => ({ taskInfo: vi.fn(), taskList: vi.fn(async () => ({ code: 200, message: '', data: [] as { state: number; name: string }[] })) }))
vi.mock('~/api/task', () => task)
const toast = vi.hoisted(() => ({ info: vi.fn(), success: vi.fn(), error: vi.fn() }))
vi.mock('~/ui/Toast', async (orig) => ({ ...(await orig<object>()), toast }))
const refresh = vi.hoisted(() => vi.fn())
vi.mock('~/pages/files/ops', async (orig) => ({ ...(await orig<object>()), refreshDirs: refresh }))
const dialogs = vi.hoisted(() => ({ paste: vi.fn(), del: vi.fn(), prompt: vi.fn(), copyMove: vi.fn(), decompress: vi.fn() }))
vi.mock('~/pages/files/dialogs/DecompressDialog', () => ({ decompressDialog: dialogs.decompress }))
vi.mock('~/pages/files/dialogs/PasteDialog', () => ({ pasteDialog: dialogs.paste }))
vi.mock('~/pages/files/dialogs/DeleteDialog', () => ({ deleteDialog: dialogs.del }))
vi.mock('~/pages/files/dialogs/CopyMoveDialog', () => ({ copyMoveDialog: dialogs.copyMove }))
vi.mock('~/ui/Dialog', async (orig) => ({ ...(await orig<object>()), promptDialog: dialogs.prompt }))

vi.mock('~/lib/copytext', () => ({ copyText: vi.fn(async () => true) }))

import { fsGet } from '~/api/fs'
import { copyText } from '~/lib/copytext'
import { runAction, type ActionCtx } from '~/pages/files/actions'
import { afterTasks } from '~/pages/files/ops'
import { clearStoredPasswords, setStoredPassword } from '~/state/files'
import { clearClip, clip, setClip } from '~/state/clipboard'
import { initRouter, loc } from '~/state/router'

beforeAll(async () => {
  await import('~/lib/task-name')
})

const obj = (name: string, is_dir = false): Obj => ({ name, size: 1, is_dir, modified: '', created: '', sign: '', thumb: '', type: 0 })
const ok = { code: 200, message: '', data: null }
const ctx = (c: Partial<ActionCtx>): ActionCtx => ({ dir: '/a', selection: [], write: true, can: () => true, clip: clip(), target: 'blank', ...c })

beforeEach(() => {
  vi.clearAllMocks()
  clearClip()
  for (const f of Object.values(api)) f.mockResolvedValue(ok)
})

describe('paste', () => {
  it('moves a cut into this folder, clears the clipboard and refreshes both folders', async () => {
    setClip({ mode: 'cut', dir: '/x', names: ['f'] })
    dialogs.paste.mockResolvedValue('overwrite')
    await runAction('paste', ctx({}))
    expect(api.fsMove).toHaveBeenCalledWith({ srcDir: '/x', dstDir: '/a', names: ['f'], conflict: 'overwrite' })
    expect(clip()).toBeNull()
    expect(refresh).toHaveBeenCalledWith(['/x', '/a'], expect.objectContaining({ gone: ['/x/f', '/a/f'] }))
  })

  it('keeps a copy on the clipboard so it can be pasted again', async () => {
    setClip({ mode: 'copy', dir: '/x', names: ['f'] })
    dialogs.paste.mockResolvedValue('skip')
    await runAction('paste', ctx({}))
    expect(api.fsCopy).toHaveBeenCalledWith({ srcDir: '/x', dstDir: '/a', names: ['f'], conflict: 'skip' })
    expect(clip()).not.toBeNull()
  })

  it('does nothing in the folder the items came from', async () => {
    setClip({ mode: 'cut', dir: '/a', names: ['f'] })
    await runAction('paste', ctx({}))
    expect(dialogs.paste).not.toHaveBeenCalled()
    expect(api.fsMove).not.toHaveBeenCalled()
  })

  it('keeps the cut when the move fails', async () => {
    setClip({ mode: 'cut', dir: '/x', names: ['f'] })
    dialogs.paste.mockResolvedValue('skip')
    api.fsMove.mockResolvedValue({ code: 500, message: 'boom', data: null })
    await runAction('paste', ctx({}))
    expect(clip()).not.toBeNull()
    expect(refresh).not.toHaveBeenCalled()
  })
})

describe('other operations', () => {
  it('deletes after confirmation and refreshes the folder', async () => {
    dialogs.del.mockResolvedValue(true)
    await runAction('delete', ctx({ target: 'multi', selection: [obj('a'), obj('b')] }))
    expect(api.fsRemove).toHaveBeenCalledWith('/a', ['a', 'b'])
    expect(refresh).toHaveBeenCalledWith(['/a'], { gone: [] })
  })

  it('invalidates the whole subtree of deleted, renamed and moved folders', async () => {
    dialogs.del.mockResolvedValue(true)
    const sel = [obj('f'), obj('X', true)]
    await runAction('delete', ctx({ target: 'multi', selection: sel }))
    expect(refresh).toHaveBeenLastCalledWith(['/a'], { gone: ['/a/X'] })
    dialogs.prompt.mockResolvedValue('Y')
    await runAction('rename', ctx({ target: 'folder', selection: [obj('X', true)] }))
    expect(refresh).toHaveBeenLastCalledWith(['/a'], { gone: ['/a/X'] })
    dialogs.copyMove.mockResolvedValue({ dst: '/b', conflict: 'skip' })
    await runAction('moveTo', ctx({ target: 'folder', selection: [obj('X', true)] }))
    expect(refresh).toHaveBeenLastCalledWith(['/a', '/b'], { gone: ['/a/X', '/b/X'] })
  })

  it('does not delete when cancelled', async () => {
    dialogs.del.mockResolvedValue(false)
    await runAction('delete', ctx({ target: 'file', selection: [obj('a')] }))
    expect(api.fsRemove).not.toHaveBeenCalled()
  })

  it('creates a folder under the current path', async () => {
    dialogs.prompt.mockResolvedValue('new')
    await runAction('mkdir', ctx({}))
    expect(api.fsMkdir).toHaveBeenCalledWith('/a/new')
    expect(refresh).toHaveBeenCalledWith(['/a'])
  })

  it('creates an empty text file without overwriting, then opens it in the editor', async () => {
    dialogs.prompt.mockResolvedValue('n.txt')
    const open = vi.fn()
    await runAction('newFile', ctx({ open }))
    expect(api.fsPutText).toHaveBeenCalledWith('/a/n.txt', '', { overwrite: false, password: '' })
    expect(refresh).toHaveBeenCalledWith(['/a'])
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ name: 'n.txt', is_dir: false }), { edit: true, dir: '/a' })
  })

  it('does not open an editor when the file could not be created', async () => {
    dialogs.prompt.mockResolvedValue('n.txt')
    api.fsPutText.mockResolvedValue({ code: 403, message: 'file exists', data: null })
    const open = vi.fn()
    await runAction('newFile', ctx({ open }))
    expect(open).not.toHaveBeenCalled()
  })

  it('refuses to copy into the same folder', async () => {
    dialogs.copyMove.mockResolvedValue({ dst: '/a', conflict: 'skip' })
    await runAction('copyTo', ctx({ target: 'file', selection: [obj('a')] }))
    expect(api.fsCopy).not.toHaveBeenCalled()
  })

  it('moves to another folder, refreshing source and target', async () => {
    dialogs.copyMove.mockResolvedValue({ dst: '/b', conflict: 'merge' })
    await runAction('moveTo', ctx({ target: 'file', selection: [obj('a')] }))
    expect(api.fsMove).toHaveBeenCalledWith({ srcDir: '/a', dstDir: '/b', names: ['a'], conflict: 'skip' })
    expect(refresh).toHaveBeenCalledWith(['/a', '/b'], { gone: [] })
  })

  it('does not report a failed rename as done', async () => {
    dialogs.prompt.mockResolvedValue('z')
    api.fsRename.mockResolvedValue({ code: 403, message: 'no', data: null })
    await runAction('rename', ctx({ target: 'file', selection: [obj('a')] }))
    expect(refresh).not.toHaveBeenCalled()
  })
})

describe('decompress (OpenList runs it as a background task)', () => {
  // The answer of v4.2.10 has `task`, where copy and move answer with `tasks`.
  const started = { code: 200, message: 'success', data: { task: [{ id: 't1', name: 'decompress [/a](/x.zip)', state: 0 }] } }
  const zip = () => ctx({ target: 'file', selection: [obj('x.zip')] })
  beforeEach(() => {
    vi.useFakeTimers()
    task.taskInfo.mockReset()
    task.taskList.mockReset().mockResolvedValue({ code: 200, message: '', data: [] })
    dialogs.decompress.mockResolvedValue({ dst: '/b', pass: '', newDir: true, overwrite: false })
  })
  afterEach(() => vi.useRealTimers())

  it('says a task was created, and refreshes the target once the task has finished (not before)', async () => {
    api.fsDecompress.mockResolvedValue(started)
    task.taskInfo.mockResolvedValueOnce({ code: 200, message: '', data: { state: 1 } })
    task.taskInfo.mockResolvedValue({ code: 200, message: '', data: { state: 2 } })
    await runAction('decompress', zip())
    expect(toast.info).toHaveBeenCalledWith('已创建后台任务', expect.objectContaining({ label: '查看' }))
    expect(refresh).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(600)
    expect(task.taskInfo).toHaveBeenLastCalledWith('decompress', 't1')
    expect(refresh).not.toHaveBeenCalled() // still running
    await vi.advanceTimersByTimeAsync(5000)
    expect(refresh).toHaveBeenCalledWith(['/b'])
  })

  it('refreshes right away when no task was started, and when the task cannot be looked up', async () => {
    await runAction('decompress', zip())
    expect(refresh).toHaveBeenCalledWith(['/b'])
    refresh.mockClear()
    api.fsDecompress.mockResolvedValue(started)
    task.taskInfo.mockResolvedValue({ code: 404, message: 'task not found', data: null })
    await runAction('decompress', zip())
    await vi.advanceTimersByTimeAsync(600)
    expect(refresh).toHaveBeenCalledWith(['/b'])
  })

  it('still notes the tasks of a copy', async () => {
    dialogs.copyMove.mockResolvedValue({ dst: '/b', conflict: 'skip' })
    api.fsCopy.mockResolvedValue({ code: 200, message: '', data: { message: 'Successfully created 1 copy task(s)', tasks: [{ id: 'c1' }] } })
    await runAction('copyTo', ctx({ target: 'file', selection: [obj('a')] }))
    expect(toast.info).toHaveBeenCalledTimes(1)
  })

  it('copy lists the folders now and again once its tasks are over', async () => {
    history.replaceState(null, '', '/a')
    initRouter('/')
    dialogs.copyMove.mockResolvedValue({ dst: '/b', conflict: 'skip' })
    api.fsCopy.mockResolvedValue({ code: 200, message: '', data: { tasks: [{ id: 't1' }] } })
    task.taskInfo.mockResolvedValueOnce({ code: 200, message: '', data: { state: 1 } })
    task.taskInfo.mockResolvedValueOnce({ code: 200, message: '', data: { state: 2 } })
    await runAction('copyTo', ctx({ target: 'file', selection: [obj('a')] }))
    expect(refresh).toHaveBeenCalledTimes(1)
    toast.info.mock.calls[0]![1].onClick()
    expect(loc().path).toBe('/@transfer/copy')
    await vi.advanceTimersByTimeAsync(600)
    expect(refresh).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(refresh).toHaveBeenCalledTimes(2)
    expect(refresh.mock.calls[1]![0]).toEqual(['/b'])
  })

  it('moving a folder across storages waits for the tasks it spawned below the target', async () => {
    history.replaceState(null, '', '/本地存储/a')
    initRouter('/')
    dialogs.copyMove.mockResolvedValue({ dst: '/本地存储/b', conflict: 'skip' })
    api.fsMove.mockResolvedValue({ code: 200, message: '', data: { tasks: [{ id: 'm1' }] } })
    task.taskInfo.mockResolvedValueOnce({ code: 200, message: '', data: { state: 2 } })
    task.taskList
      .mockResolvedValueOnce({ code: 200, message: '', data: [{ state: 1, name: 'move [/本地存储](/a/d/x) to [/本地存储](/b/d)' }] })
      .mockResolvedValueOnce({ code: 200, message: '', data: [] })
    await runAction('moveTo', ctx({ dir: '/本地存储/a', target: 'folder', selection: [obj('d', true)] }))
    expect(refresh).toHaveBeenCalledTimes(1)
    toast.info.mock.calls[0]![1].onClick()
    expect(loc().path).toBe('/@transfer/copy')
    await vi.advanceTimersByTimeAsync(600)
    expect(refresh).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(500)
    expect(refresh).toHaveBeenCalledTimes(2)
    expect(refresh.mock.calls[1]![0]).toEqual(['/本地存储/a', '/本地存储/b'])
  })

  it('cut-paste across storages waits for the move task', async () => {
    setClip({ mode: 'cut', dir: '/x', names: ['f'] })
    dialogs.paste.mockResolvedValue('skip')
    api.fsMove.mockResolvedValue({ code: 200, message: '', data: { tasks: [{ id: 'm1' }] } })
    task.taskInfo.mockResolvedValueOnce({ code: 200, message: '', data: { state: 1 } })
    task.taskInfo.mockResolvedValueOnce({ code: 200, message: '', data: { state: 2 } })
    await runAction('paste', ctx({ dir: '/a' }))
    expect(refresh).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(600)
    expect(task.taskInfo).toHaveBeenLastCalledWith('move', 'm1')
    expect(refresh).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(refresh).toHaveBeenCalledTimes(2)
    expect(refresh.mock.calls[1]![0]).toEqual(['/x', '/a'])
  })

  it('decompress waits for the uploads it started into the target', async () => {
    history.replaceState(null, '', '/本地存储')
    initRouter('/')
    dialogs.decompress.mockResolvedValue({ dst: '/本地存储/a', pass: '', newDir: true, overwrite: false })
    api.fsDecompress.mockResolvedValue(started)
    task.taskInfo.mockResolvedValueOnce({ code: 200, message: '', data: { state: 2 } })
    task.taskList
      .mockResolvedValueOnce({ code: 200, message: '', data: [{ state: 1, name: 'upload Extras to [/本地存储](/a/sub)' }] })
      .mockResolvedValueOnce({ code: 200, message: '', data: [] })
    await runAction('decompress', zip())
    toast.info.mock.calls[0]![1].onClick()
    expect(loc().path).toBe('/@transfer/decompress')
    await vi.advanceTimersByTimeAsync(600)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(refresh).toHaveBeenLastCalledWith(['/本地存储/a'])
    await vi.advanceTimersByTimeAsync(500)
    expect(refresh).toHaveBeenCalledTimes(2)
    expect(refresh).toHaveBeenLastCalledWith(['/本地存储/a'], { deepTree: true })
  })

  it('afterTasks treats Errored (5) as not over', async () => {
    task.taskInfo.mockResolvedValueOnce({ code: 200, message: '', data: { state: 5 } })
    task.taskInfo.mockResolvedValueOnce({ code: 200, message: '', data: { state: 2 } })
    let done = false
    const p = afterTasks('copy', ['t1']).then(() => { done = true })
    await vi.advanceTimersByTimeAsync(600)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    await p
    expect(done).toBe(true)
  })
})

describe('search hits (an index search answers without signs)', () => {
  const hit = obj('文档/config.json') // a hit's name is its path below the searched folder
  const search = (c: Partial<ActionCtx>) => ctx({ target: 'file', selection: [hit], readOnly: true, ...c })
  beforeEach(() => {
    vi.mocked(fsGet).mockResolvedValue({ code: 200, message: '', data: { ...hit, name: 'config.json', sign: 'SIG=:0', raw_url: '', readme: '', header: '', provider: 'Local', related: null } })
    setStoredPassword('/a/文档', 'pw')
  })
  afterEach(() => clearStoredPasswords())

  it('copies a link signed by /fs/get, asked with the folder password', async () => {
    await runAction('copyLink', search({}))
    expect(fsGet).toHaveBeenCalledWith('/a/文档/config.json', 'pw')
    expect(copyText).toHaveBeenCalledWith(expect.stringMatching(/\/d\/a\/%E6%96%87%E6%A1%A3\/config\.json\?sign=SIG=:0$/))
  })

  it('downloads through a signed link', async () => {
    const hrefs: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      hrefs.push(this.href)
    })
    await runAction('download', search({}))
    expect(hrefs).toEqual([expect.stringMatching(/config\.json\?sign=SIG=:0$/)])
  })

  it('never hands out an unsigned link when the look-up fails', async () => {
    vi.mocked(fsGet).mockResolvedValue({ code: 403, message: 'password is incorrect', data: null as never })
    await runAction('copyLink', search({}))
    expect(copyText).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('password is incorrect')
  })

  it('opens a hit in a new tab at its address in the app (the viewer signs it there)', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    await runAction('openNewTab', search({}))
    expect(open).toHaveBeenCalledWith('/a/%E6%96%87%E6%A1%A3/config.json', '_blank', 'noopener')
    expect(fsGet).not.toHaveBeenCalled()
  })

  it('leaves listed files alone: their listing already signed them', async () => {
    await runAction('copyLink', ctx({ target: 'file', selection: [{ ...obj('x.txt'), sign: 'S' }] }))
    expect(fsGet).not.toHaveBeenCalled()
    expect(copyText).toHaveBeenCalledWith(expect.stringMatching(/\/d\/a\/x\.txt\?sign=S$/))
  })
})

describe('rename (F2) of letter case only', () => {
  it('goes through a temporary name, as storage that ignores case refuses the new name as taken', async () => {
    dialogs.prompt.mockResolvedValue('A.txt')
    await runAction('rename', ctx({ target: 'file', selection: [obj('a.txt')] }))
    const calls = api.fsRename.mock.calls as [string, string][]
    expect(calls).toHaveLength(2)
    expect(calls[0]![0]).toBe('/a/a.txt')
    expect(calls[0]![1]).toMatch(/^a\.olw-tmp-[0-9a-z]{6}\.txt$/)
    expect(calls[1]).toEqual([`/a/${calls[0]![1]}`, 'A.txt'])
    expect(refresh).toHaveBeenCalledWith(['/a'], { gone: [] })
  })

  it('any other new name is one rename', async () => {
    dialogs.prompt.mockResolvedValue('b.txt')
    await runAction('rename', ctx({ target: 'file', selection: [obj('a.txt')] }))
    expect(api.fsRename.mock.calls).toEqual([['/a/a.txt', 'b.txt']])
  })
})
