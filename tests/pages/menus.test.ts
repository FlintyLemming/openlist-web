import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('~/state/session', async (orig) => ({ ...(await orig<object>()), can: () => true, permBit: () => true }))

import { actionById, actionsFor, type ActionId } from '~/pages/files/actions'
import { setPageFolder } from '~/pages/files/location'
import { buildCtx, viewItems } from '~/pages/files/menus'
import { initRouter } from '~/state/router'

const at = (url: string) => {
  history.replaceState(null, '', url)
  initRouter('/')
}

afterEach(() => setPageFolder(null))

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
})

describe('viewItems', () => {
  const ids = (xs: ReturnType<typeof viewItems>) => xs.map((x) => ('separator' in x ? '|' : x.id))
  it('lists view, row heights and the created-date column; without dates (the phone table) the last group goes', () => {
    expect(ids(viewItems())).toEqual(['list', 'grid', '|', 'row24', 'row28', 'row36', '|', 'created'])
    expect(ids(viewItems({ dates: false }))).toEqual(['list', 'grid', '|', 'row24', 'row28', 'row36'])
  })
})
