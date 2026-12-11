import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const api = vi.hoisted(() => ({ fsList: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('~/state/session', async (orig) => ({ ...(await orig<object>()), can: () => true, permBit: () => true }))

import { actionById, actionsFor, type ActionId } from '~/pages/files/actions'
import { setPageFolder } from '~/pages/files/location'
import { buildCtx, contextMenu, sortItems, viewItems } from '~/pages/files/menus'
import { dir } from '~/state/files'
import { defaultPrefs, prefs, setPref } from '~/state/prefs'
import { initRouter } from '~/state/router'

const at = (url: string) => {
  history.replaceState(null, '', url)
  initRouter('/')
}

afterEach(() => {
  setPageFolder(null)
  setPref('sort', defaultPrefs().sort)
  setPref('mixFolders', defaultPrefs().mixFolders)
})

describe('buildCtx', () => {
  it('shows what acts in the folder greyed, never live, while a file address is still being resolved', () => {
    at('/a/f.txt') // no listing yet, the folder is not known
    setPageFolder(null)
    const c = buildCtx(undefined, 'blank')
    for (const id of ['mkdir', 'newFile', 'upload', 'uploadFolder', 'offlineDownload', 'removeEmptyDirs', 'refresh'] as ActionId[]) {
      expect([id, actionById(id).perm(c)]).toEqual([id, true]) // the toolbar keeps its buttons
      expect([id, actionById(id).when(c)]).toEqual([id, false]) // but none of them can act on a guessed folder
    }
    expect(actionsFor(c).map((a) => a.id)).toEqual(['selectAll'])
  })

  it('acts in the folder the address resolved to while that folder is listed (or asks for its password)', () => {
    at('/a/f.txt')
    setPageFolder('/a')
    const c = buildCtx(undefined, 'blank')
    expect(c.dir).toBe('/a')
    expect(actionsFor(c).map((a) => a.id)).toContain('upload')
  })
  it('greys out write actions when the folder is locked behind a password (need-password)', async () => {
    at('/secret')
    setPageFolder('/secret')
    api.fsList.mockResolvedValueOnce({ code: 403, message: 'password is incorrect', data: null })
    await dir.open('/secret', { refresh: true })
    expect(dir.state().kind).toBe('need-password')
    const c = buildCtx(undefined, 'blank')
    expect(c.pending).toBe(true)
    for (const id of ['upload', 'mkdir', 'newFile', 'offlineDownload'] as ActionId[]) {
      expect(actionById(id).perm(c)).toBe(true)
      expect(actionById(id).when(c)).toBe(false)
    }
    api.fsList.mockResolvedValueOnce({ code: 200, message: '', data: { content: [], total: 0, readme: '', header: '', write: true, provider: 'Local' } })
    await dir.open('/secret', { refresh: true })
  })
})

describe('viewItems and sortItems', () => {
  const ids = (xs: ReturnType<typeof viewItems>) => xs.map((x) => ('separator' in x ? '|' : x.id))
  it('lists view, sort options, row heights and the created-date column; without dates (the phone table) the last group goes', () => {
    expect(ids(viewItems())).toEqual(['list', 'grid', '|', 'sort-name', 'sort-size', 'sort-modified', 'sort-mix-folders', '|', 'row24', 'row28', 'row36', '|', 'created'])
    expect(ids(viewItems({ dates: false }))).toEqual(['list', 'grid', '|', 'sort-name', 'sort-size', 'sort-modified', 'sort-mix-folders', '|', 'row24', 'row28', 'row36'])
    expect(ids(viewItems({ dates: false, rows: false }))).toEqual(['list', 'grid', '|', 'sort-name', 'sort-size', 'sort-modified', 'sort-mix-folders'])
    expect(ids(viewItems({ sort: false }))).toEqual(['list', 'grid', '|', 'row24', 'row28', 'row36', '|', 'created'])
  })

  it('toggles sort direction when re-selecting the active sort key', () => {
    const bySize = sortItems().find((x) => !('separator' in x) && x.id === 'sort-size')
    expect(bySize && !('separator' in bySize)).toBe(true)
    if (bySize && !('separator' in bySize)) bySize.onSelect()
    expect({ ...prefs.sort }).toEqual({ key: 'size', dir: 'asc' })
    const again = sortItems().find((x) => !('separator' in x) && x.id === 'sort-size')
    if (again && !('separator' in again)) again.onSelect()
    expect({ ...prefs.sort }).toEqual({ key: 'size', dir: 'desc' })
  })

  it('toggles mixFolders as a checkbox without altering prefs.sort', () => {
    setPref('sort', { key: 'size', dir: 'desc' })
    const mix = sortItems().find((x) => !('separator' in x) && x.id === 'sort-mix-folders')
    expect(mix && !('separator' in mix)).toBe(true)
    if (mix && !('separator' in mix)) {
      expect(mix.checked).toBe(false)
      expect(mix.radio).toBeUndefined()
      mix.onSelect()
    }
    expect(prefs.mixFolders).toBe(true)
    expect({ ...prefs.sort }).toEqual({ key: 'size', dir: 'desc' })
    const again = sortItems().find((x) => !('separator' in x) && x.id === 'sort-mix-folders')
    expect(again && !('separator' in again) ? again.checked : null).toBe(true)
    if (again && !('separator' in again)) again.onSelect()
    expect(prefs.mixFolders).toBe(false)
    expect({ ...prefs.sort }).toEqual({ key: 'size', dir: 'desc' })
  })
})

describe('contextMenu on search hits', () => {
  it('adds 打开所在文件夹 for a single search hit and navigates to its parent folder', () => {
    at('/root?q=pic')
    const hit: Obj = { name: 'sub/pic.jpg', size: 10, is_dir: false, modified: '', created: '', sign: '', thumb: '', type: 5 }
    const items = contextMenu({
      dir: '/root', selection: [hit], write: false, can: () => true, clip: null, target: 'file', readOnly: true,
    })
    const openFolder = items.find((x) => !('separator' in x) && x.id === 'openFolder')
    expect(openFolder && !('separator' in openFolder) ? openFolder.label : null).toBe('打开所在文件夹')
    if (openFolder && !('separator' in openFolder)) openFolder.onSelect()
    expect(location.pathname).toBe('/root/sub')
  })
})
