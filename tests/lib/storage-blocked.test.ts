import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

/** The browser blocks site data: merely reading the storage globals throws (Chrome / Firefox with cookies blocked). */
function blockStorage() {
  const denied = () => {
    throw new DOMException('Access is denied', 'SecurityError')
  }
  vi.spyOn(window, 'localStorage', 'get').mockImplementation(denied)
  vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(denied)
}

const ok = (names: string[]) => ({
  code: 200, message: 'success',
  data: { content: names.map((name): Obj => ({ name, size: 1, is_dir: false, modified: '', created: '', sign: '', thumb: '', type: 0 })), total: names.length, readme: '', header: '', write: true, provider: 'Local' },
})

beforeEach(() => {
  sessionStorage.clear()
  vi.resetModules()
})
afterEach(() => vi.restoreAllMocks())

describe('storage helpers with the session store', () => {
  it('never throw when the sessionStorage global throws', async () => {
    const { readJSON, writeJSON, removeKey } = await import('~/lib/storage')
    blockStorage()
    expect(readJSON('olw.k', 'fb', 'session')).toBe('fb')
    expect(writeJSON('olw.k', 1, 'session')).toBe(false)
    expect(() => removeKey('olw.k', 'session')).not.toThrow()
    expect(() => removeKey('olw.k')).not.toThrow()
  })

  it('read, write and remove in the session store', async () => {
    const { readJSON, writeJSON, removeKey } = await import('~/lib/storage')
    expect(writeJSON('olw.k', { a: 1 }, 'session')).toBe(true)
    expect(sessionStorage.getItem('olw.k')).toBe('{"a":1}')
    expect(readJSON('olw.k', null, 'session')).toEqual({ a: 1 })
    removeKey('olw.k', 'session')
    expect(sessionStorage.getItem('olw.k')).toBeNull()
  })
})

describe('folder passwords and listings with blocked storage', () => {
  it('lists a folder instead of hanging on the spinner', async () => {
    const { createDirStore } = await import('~/state/files')
    blockStorage()
    const list = vi.fn(async () => ok(['a.txt']))
    const s = createDirStore({ list: list as never, hideRules: () => [], pageSize: () => 30 })
    await s.open('/a')
    expect(list).toHaveBeenCalledTimes(1)
    expect(s.state().kind).toBe('ready')
  })

  it('keeps a typed folder password in memory for the page session', async () => {
    const { setStoredPassword, storedPasswordFor } = await import('~/state/files')
    blockStorage()
    setStoredPassword('/本地存储/加密', 'pw1')
    expect(storedPasswordFor('/本地存储/加密/子目录')).toBe('pw1')
    setStoredPassword('/本地存储/加密', '')
    expect(storedPasswordFor('/本地存储/加密/子目录')).toBe('')
  })
})
