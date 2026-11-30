import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const api = vi.hoisted(() => ({
  fsMkdir: vi.fn(), fsMove: vi.fn(), fsCopy: vi.fn(), fsRemove: vi.fn(), fsRename: vi.fn(),
  fsBatchRename: vi.fn(), fsDecompress: vi.fn(), fsPutText: vi.fn(), fsRemoveEmptyDirs: vi.fn(),
}))
vi.mock('~/api/fs', () => ({ ...api, fsList: vi.fn(), fsGet: vi.fn(), fsDirs: vi.fn() }))
const refresh = vi.hoisted(() => vi.fn())
vi.mock('~/pages/files/ops', async (orig) => ({ ...(await orig<object>()), refreshDirs: refresh }))
const dialogs = vi.hoisted(() => ({ paste: vi.fn(), del: vi.fn(), prompt: vi.fn(), copyMove: vi.fn() }))
vi.mock('~/pages/files/dialogs/PasteDialog', () => ({ pasteDialog: dialogs.paste }))
vi.mock('~/pages/files/dialogs/DeleteDialog', () => ({ deleteDialog: dialogs.del }))
vi.mock('~/pages/files/dialogs/CopyMoveDialog', () => ({ copyMoveDialog: dialogs.copyMove }))
vi.mock('~/ui/Dialog', async (orig) => ({ ...(await orig<object>()), promptDialog: dialogs.prompt }))

import { runAction, type ActionCtx } from '~/pages/files/actions'
import { clearClip, clip, setClip } from '~/state/clipboard'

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
