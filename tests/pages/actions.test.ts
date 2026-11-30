import { describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'
import { actionsFor, runAction, type ActionCtx } from '~/pages/files/actions'
import { initRouter, loc } from '~/state/router'
import { Perm } from '~/state/session'

const obj = (name: string, is_dir = false): Obj =>
  ({ name, size: 1, is_dir, modified: '', created: '', sign: '', thumb: '', type: 0 })
const zip = obj('Extras.zip')

const base: ActionCtx = { dir: '/a', selection: [], write: false, can: () => true, clip: null, target: 'blank' }
const ids = (c: Partial<ActionCtx>) => actionsFor({ ...base, ...c }).map((a) => a.id)

describe('actionsFor', () => {
  it('offers only read actions while search results are shown', () => {
    const readOnly = ['open', 'openNewTab', 'download', 'copyLink', 'copyPath', 'details', 'refresh', 'selectAll']
    for (const target of ['file', 'folder', 'multi', 'blank'] as const) {
      const sel = target === 'blank' ? [] : target === 'multi' ? [zip, obj('b.zip')] : [target === 'folder' ? obj('d', true) : zip]
      const got = ids({ target, selection: sel, readOnly: true, write: true, clip: { mode: 'cut', dir: '/z', names: ['q'] } as never })
      expect(got.every((id) => readOnly.includes(id))).toBe(true)
    }
    expect(ids({ target: 'file', selection: [zip], readOnly: true })).toEqual(['open', 'openNewTab', 'download', 'copyLink', 'details'])
  })

  it('ignores write shortcuts while search results are shown', async () => {
    const del = vi.spyOn(console, 'error')
    await runAction('delete', { ...base, target: 'file', selection: [zip], readOnly: true })
    await runAction('rename', { ...base, target: 'file', selection: [zip], readOnly: true })
    expect(del).not.toHaveBeenCalled()
  })

  it('offers only browsing items to a guest without permissions', () => {
    expect(ids({ target: 'file', can: () => false, write: false })).toEqual(['open', 'openNewTab', 'download', 'copyLink', 'details'])
  })

  it('offers everything for a single archive to an admin', () => {
    expect(ids({ target: 'file', can: () => true, write: true, selection: [zip] })).toEqual([
      'open', 'openNewTab', 'download', 'copyLink', 'rename', 'copyTo', 'moveTo', 'cut', 'copy', 'delete', 'decompress', 'details',
    ])
  })

  it('offers decompress only for a single archive', () => {
    expect(ids({ target: 'file', selection: [obj('a.txt')] })).not.toContain('decompress')
    expect(ids({ target: 'multi', selection: [zip, obj('b.zip')] })).not.toContain('decompress')
  })

  it('has folder and multi-selection menus', () => {
    expect(ids({ target: 'folder', selection: [obj('d', true)] })).toEqual([
      'open', 'openNewTab', 'copyPath', 'rename', 'copyTo', 'moveTo', 'cut', 'copy', 'delete', 'details',
    ])
    expect(ids({ target: 'multi', selection: [obj('a'), obj('b')] })).toEqual(['copyLink', 'batchRename', 'copyTo', 'moveTo', 'cut', 'copy', 'delete'])
    expect(ids({ target: 'multi', selection: [obj('a'), obj('d', true)] })).toEqual(['copyPath', 'batchRename', 'copyTo', 'moveTo', 'cut', 'copy', 'delete'])
  })

  it('lets a copy-only user create and upload where the folder is writable, and paste copies', () => {
    expect(ids({ target: 'blank', can: (p) => p === Perm.Copy, write: true, clip: { mode: 'copy', dir: '/x', names: ['a'] } })).toEqual([
      'mkdir', 'newFile', 'upload', 'uploadFolder', 'paste', 'refresh', 'selectAll',
    ])
  })

  it('needs the move permission to paste a cut', () => {
    expect(ids({ target: 'blank', can: (p) => p === Perm.Copy, write: true, clip: { mode: 'cut', dir: '/x', names: ['a'] } })).not.toContain('paste')
  })

  it('hides write items in a read-only folder and shows remove-empty-folders with the remove permission', () => {
    expect(ids({ target: 'blank', can: () => false, write: false })).toEqual(['refresh', 'selectAll'])
    expect(ids({ target: 'blank', can: (p) => p === Perm.Remove, write: false })).toEqual(['removeEmptyDirs', 'refresh', 'selectAll'])
  })
})

describe('runAction', () => {
  it('ignores actions the context does not allow', async () => {
    const run = vi.fn()
    await runAction('delete', { ...base, can: () => false, target: 'file', selection: [obj('a')], open: run })
    expect(run).not.toHaveBeenCalled()
  })

  it('opens a folder through the supplied handler', async () => {
    const open = vi.fn()
    const d = obj('d', true)
    await runAction('open', { ...base, target: 'folder', selection: [d], open })
    expect(open).toHaveBeenCalledWith(d)
  })

  it('opens a file at its own address when no handler is supplied', async () => {
    history.replaceState(null, '', '/a')
    initRouter('/')
    await runAction('open', { ...base, target: 'file', selection: [obj('f.txt')] })
    expect(loc().path).toBe('/a/f.txt')
  })
})
