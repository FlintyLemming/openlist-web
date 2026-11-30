import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('~/state/session', async (orig) => ({ ...(await orig<object>()), can: () => true }))

import { actionsFor } from '~/pages/files/actions'
import { setPageFolder } from '~/pages/files/location'
import { buildCtx } from '~/pages/files/menus'
import { initRouter } from '~/state/router'

const at = (url: string) => {
  history.replaceState(null, '', url)
  initRouter('/')
}

afterEach(() => setPageFolder(null))

describe('buildCtx', () => {
  it('offers nothing to create, upload or paste while a file address is still being resolved', () => {
    at('/a/f.txt') // no listing yet, the folder is not known
    setPageFolder(null)
    const ids = actionsFor(buildCtx(undefined, 'blank')).map((a) => a.id)
    for (const id of ['mkdir', 'newFile', 'upload', 'uploadFolder', 'removeEmptyDirs']) expect(ids).not.toContain(id)
  })

  it('acts in the folder the address resolved to while that folder is listed (or asks for its password)', () => {
    at('/a/f.txt')
    setPageFolder('/a')
    const c = buildCtx(undefined, 'blank')
    expect(c.dir).toBe('/a')
    expect(actionsFor(c).map((a) => a.id)).toContain('upload')
  })
})
