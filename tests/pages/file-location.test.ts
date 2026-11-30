import { createRoot, createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Resp } from '~/api/http'
import type { FsGetData, Obj } from '~/api/types'
import { emptySel } from '~/lib/selection'
import { afterViewer, createFileLocation } from '~/pages/files/location'
import { passwordFor, type DirData } from '~/state/files'
import { initRouter, loc, navigate } from '~/state/router'

const obj = (name: string, is_dir = false): Obj => ({ name, size: 1, is_dir, modified: '', created: '', sign: '', thumb: '', type: 0 })
const got = (name: string, is_dir = false): Resp<FsGetData> => ({
  code: 200, message: 'success', data: { ...obj(name, is_dir), raw_url: 'http://h/p/x', readme: '', header: '', provider: 'Local', related: null },
})
const listingOf = (path: string, objs: Obj[]): DirData =>
  ({ path, objs, allObjs: objs, total: objs.length, readme: '', header: '', write: true, provider: '', page: 1, hasMore: false }) as DirData

const denied: Resp<FsGetData> = { code: 403, message: 'password is incorrect or you have no permission', data: null as never }

const tick = () => new Promise((r) => setTimeout(r, 0))
/**
 * Lets the history settle: waits for the browser's popstate (jsdom delivers it as a later task, which a fixed 30 ms
 * missed on a busy machine) and then for 30 ms without another one (a refused leave puts the entry back, which is
 * a second popstate). With no popstate at all (an address replaced, not stepped) it gives up after 300 ms.
 */
const popped = () =>
  new Promise<void>((resolve) => {
    let timer = setTimeout(done, 300)
    function bump() {
      clearTimeout(timer)
      timer = setTimeout(done, 30)
    }
    function done() {
      window.removeEventListener('popstate', bump)
      resolve()
    }
    window.addEventListener('popstate', bump)
  })

let dispose: (() => void) | undefined
afterEach(() => dispose?.())

/** `table`: a password table the way the session keeps it (nearest folder with a password wins). */
function setup(
  at: string,
  o: { get?: (p: string, pwd: string) => Promise<Resp<FsGetData>>; listing?: DirData | null; table?: Record<string, string> } = {},
) {
  history.replaceState(null, '', at)
  initRouter('/')
  const [listing, setListing] = createSignal<DirData | null>(o.listing ?? null)
  const get = vi.fn(async (p: string, pwd: string) => (o.get ? o.get(p, pwd) : got(p.slice(p.lastIndexOf('/') + 1), true)))
  const table = o.table ?? {}
  const setPassword = vi.fn((p: string, pwd: string) => void (table[p] = pwd))
  const fl = createRoot((d) => {
    dispose = d
    return createFileLocation({ listing, get, password: (p) => passwordFor(p, table), setPassword })
  })
  return { fl, get, setListing, setPassword }
}

beforeEach(() => vi.restoreAllMocks())

describe('createFileLocation', () => {
  it('knows the root is a folder without asking the server', () => {
    const { fl, get } = setup('/')
    expect(fl.place()).toEqual({ folder: '/', file: null })
    expect(get).not.toHaveBeenCalled()
  })

  it('resolves a deep link to a file with /fs/get, then shows its folder under the viewer', async () => {
    const { fl, get } = setup('/a/f.txt', { get: async () => got('f.txt') })
    expect(fl.place().folder).toBeNull()
    await tick()
    expect(get).toHaveBeenCalledWith('/a/f.txt', '', expect.any(AbortSignal))
    expect(fl.place()).toMatchObject({ folder: '/a', file: '/a/f.txt' })
    expect(fl.place().data?.name).toBe('f.txt')
  })

  it('opens a folder address as a folder', async () => {
    const { fl } = setup('/a/b')
    await tick()
    expect(fl.place()).toEqual({ folder: '/a/b', file: null })
  })

  it('sends ?pwd= with the first look-up and keeps it for the folder of a file address', async () => {
    const { get, setPassword } = setup('/a/f.txt?pwd=x', { get: async () => got('f.txt') })
    await tick()
    expect(get).toHaveBeenCalledWith('/a/f.txt', 'x', expect.any(AbortSignal))
    expect(setPassword).toHaveBeenCalledWith('/a', 'x')
    expect(setPassword).not.toHaveBeenCalledWith('/a/f.txt', 'x') // folders have passwords, files do not
  })

  it('keeps ?pwd= for a folder address', async () => {
    const { setPassword } = setup('/a/b?pwd=y')
    await tick()
    expect(setPassword).toHaveBeenCalledWith('/a/b', 'y')
  })

  it('lets the password typed at the folder prompt win over a wrong ?pwd= on a file address', async () => {
    const table: Record<string, string> = {}
    const { fl, get, setListing } = setup('/lock/f.txt?pwd=wrong', { table, get: async (_p, pwd) => (pwd === 'right' ? got('f.txt') : denied) })
    await tick()
    expect(fl.place()).toEqual({ folder: '/lock', file: null }) // the folder asks for its password
    table['/lock'] = 'right' // typed at the prompt
    setListing(listingOf('/lock', [obj('f.txt')]))
    await tick()
    expect(get).toHaveBeenLastCalledWith('/lock/f.txt', 'right', expect.any(AbortSignal))
    expect(fl.place()).toMatchObject({ folder: '/lock', file: '/lock/f.txt' })
  })

  describe('an outdated ?pwd= while the right password is saved', () => {
    /** /lock wants "right"; everything else opens without a password. */
    const server = async (p: string, pwd: string) =>
      p === '/lock' || p.startsWith('/lock/') ? (pwd !== 'right' ? denied : p === '/lock/f.txt' ? got('f.txt') : got(p.slice(p.lastIndexOf('/') + 1), true)) : got('', true)

    it('opens the file with the saved password and saves nothing new', async () => {
      const table: Record<string, string> = { '/lock': 'right' }
      const { fl, setPassword } = setup('/lock/f.txt?pwd=old', { table, get: server })
      await tick()
      expect(fl.place()).toMatchObject({ folder: '/lock', file: '/lock/f.txt' })
      expect(setPassword).not.toHaveBeenCalled()
      expect(table).toEqual({ '/lock': 'right' })
    })

    it('opens the folder with the saved password and keeps it', async () => {
      const table: Record<string, string> = { '/lock': 'right' }
      const { fl, setPassword } = setup('/lock?pwd=old', { table, get: server })
      await tick()
      expect(fl.place()).toEqual({ folder: '/lock', file: null })
      expect(setPassword).not.toHaveBeenCalled()
      expect(table).toEqual({ '/lock': 'right' })
    })

    it('keeps the saved password when Back returns to the entry with the outdated ?pwd=', async () => {
      const table: Record<string, string> = {}
      const { fl } = setup('/lock?pwd=old', { table, get: server })
      await tick()
      expect(fl.place()).toEqual({ folder: '/lock', file: null }) // its listing asks for the password
      expect(table).toEqual({}) // the refused ?pwd= is not kept
      table['/lock'] = 'right' // typed at the prompt
      fl.expect('/lock/sub', 'dir')
      navigate('/lock/sub')
      expect(fl.place()).toEqual({ folder: '/lock/sub', file: null })
      history.back() // onto /lock?pwd=old, a path the page knows
      await popped()
      expect(fl.place()).toEqual({ folder: '/lock', file: null })
      expect(table).toEqual({ '/lock': 'right' })
    })

    it('keeps a ?pwd= on a path the page knows once a look-up has accepted it', async () => {
      const table: Record<string, string> = {}
      const { fl, get } = setup('/', { table, listing: listingOf('/', [obj('lock', true)]), get: server })
      await tick()
      navigate('/lock', { query: { pwd: 'right' } }) // known from the listing, yet the password is checked first
      await tick()
      expect(get).toHaveBeenCalledWith('/lock', 'right', expect.any(AbortSignal))
      expect(fl.place()).toEqual({ folder: '/lock', file: null })
      expect(table).toEqual({ '/lock': 'right' })
    })
  })

  it('tells files from folders of the listed folder without asking the server', async () => {
    const { fl, get } = setup('/a', { listing: listingOf('/a', [obj('f.txt'), obj('sub', true)]) })
    await tick()
    get.mockClear()
    navigate('/a/f.txt')
    expect(fl.place()).toEqual({ folder: '/a', file: '/a/f.txt' })
    navigate('/a')
    expect(fl.place()).toEqual({ folder: '/a', file: null })
    navigate('/a/sub')
    expect(fl.place()).toEqual({ folder: '/a/sub', file: null })
    navigate('/')
    expect(fl.place()).toEqual({ folder: '/', file: null })
    expect(get).not.toHaveBeenCalled()
  })

  it('takes a hint for paths it cannot see in the listing', async () => {
    const { fl, get } = setup('/a', { listing: listingOf('/a', []) })
    await tick()
    get.mockClear()
    fl.expect('/x/y', 'dir')
    navigate('/x/y')
    expect(fl.place()).toEqual({ folder: '/x/y', file: null })
    expect(get).not.toHaveBeenCalled()
  })

  it('ignores an answer that arrives after the user moved on', async () => {
    let release!: (r: Resp<FsGetData>) => void
    const { fl } = setup('/slow/f.txt', { get: () => new Promise((r) => (release = r)) })
    navigate('/')
    release(got('f.txt'))
    await tick()
    expect(fl.place()).toEqual({ folder: '/', file: null })
  })

  it('lets the listing report other errors', async () => {
    const { fl } = setup('/nope', { get: async () => ({ code: 500, message: 'object not found', data: null as never }) })
    await tick()
    expect(fl.place()).toEqual({ folder: '/nope', file: null })
  })

  it('asks for the folder password first, then opens the file', async () => {
    const table: Record<string, string> = {}
    // Everything in /lock wants its password; the file and the folder both answer 403 without it.
    const { fl, get, setListing } = setup('/lock/f.txt', {
      table,
      get: async (p, pwd) => (pwd !== 'right' ? denied : p === '/lock' ? got('lock', true) : got('f.txt')),
    })
    await tick()
    expect(fl.place()).toEqual({ folder: '/lock', file: null }) // its listing asks for the password
    table['/lock'] = 'right'
    setListing(listingOf('/lock', [obj('f.txt')])) // the password was accepted
    await tick()
    expect(get.mock.calls.map((c) => c[0])).toEqual(['/lock/f.txt', '/lock', '/lock/f.txt'])
    expect(fl.place()).toMatchObject({ folder: '/lock', file: '/lock/f.txt' })
  })

  it('opens a protected folder address at once, without showing its parent first', async () => {
    const { fl, get } = setup('/lock', { get: async (p) => (p === '/lock' ? denied : got('', true)) })
    await tick()
    expect(fl.place()).toEqual({ folder: '/lock', file: null }) // its listing asks for the password
    expect(get.mock.calls.map((c) => c[0])).toEqual(['/lock', '/'])
  })

  it('treats a protected address whose folder lists fine as a protected folder', async () => {
    const { fl } = setup('/a/lock', {
      listing: listingOf('/a', []),
      get: async () => ({ code: 403, message: 'password is incorrect or you have no permission', data: null as never }),
    })
    await tick()
    expect(fl.place()).toEqual({ folder: '/a/lock', file: null })
  })
})

describe('viewer history', () => {
  const start = async (at = '/a') => {
    const s = setup(at, { listing: listingOf('/a', [obj('f.txt'), obj('g.txt')]) })
    await tick()
    return s
  }

  it('opens a file as a new entry and closes it by going back to the folder', async () => {
    const { fl } = await start()
    const len = history.length
    fl.openFile('/a/f.txt', { fromFolder: true })
    expect(location.pathname).toBe('/a/f.txt')
    expect(history.length).toBe(len + 1)
    expect(fl.place()).toEqual({ folder: '/a', file: '/a/f.txt' })
    const back = vi.spyOn(history, 'back')
    fl.closeFile()
    expect(back).toHaveBeenCalled()
    await popped()
    expect(loc().path).toBe('/a')
    expect(fl.place()).toEqual({ folder: '/a', file: null })
  })

  it('switches files in place and still closes back to the folder', async () => {
    const { fl } = await start()
    fl.openFile('/a/f.txt', { fromFolder: true })
    const len = history.length
    fl.switchFile('/a/g.txt')
    expect(history.length).toBe(len)
    expect(fl.place().file).toBe('/a/g.txt')
    const back = vi.spyOn(history, 'back')
    fl.closeFile()
    expect(back).toHaveBeenCalled()
  })

  it('closes by replacing the address when the folder is not the previous entry', async () => {
    const { fl } = await start()
    fl.openFile('/a/f.txt', { fromFolder: false })
    const len = history.length
    const back = vi.spyOn(history, 'back')
    fl.closeFile()
    expect(back).not.toHaveBeenCalled()
    expect(history.length).toBe(len)
    expect(location.pathname).toBe('/a')
    expect(fl.place()).toEqual({ folder: '/a', file: null })
  })

  it('keeps the page of a paged folder in the file address', async () => {
    const { fl } = await start('/a?page=2')
    fl.openFile('/a/f.txt', { fromFolder: true })
    expect(location.pathname + location.search).toBe('/a/f.txt?page=2')
    fl.closeFile()
    await popped()
    expect(location.pathname + location.search).toBe('/a?page=2')
  })

  it('stays on the file when the guard refuses to leave it', async () => {
    const { fl } = await start()
    fl.openFile('/a/f.txt', { fromFolder: true })
    fl.setGuard(() => Promise.resolve(false))
    history.back() // the browser's back button
    await popped()
    expect(location.pathname).toBe('/a/f.txt')
    expect(fl.place()).toEqual({ folder: '/a', file: '/a/f.txt' })
    fl.setGuard(() => true)
    history.back()
    await popped()
    expect(fl.place()).toEqual({ folder: '/a', file: null })
  })

  it('keeps the way back to the folder after refusing to leave with the back button', async () => {
    const { fl } = await start()
    fl.openFile('/a/f.txt', { fromFolder: true })
    fl.setGuard(() => Promise.resolve(false))
    history.back()
    await popped()
    expect(location.pathname).toBe('/a/f.txt')
    fl.setGuard(() => true)
    const back = vi.spyOn(history, 'back')
    fl.closeFile()
    expect(back).toHaveBeenCalled()
    await popped()
    expect(location.pathname).toBe('/a')
    expect(fl.place()).toEqual({ folder: '/a', file: null })
  })

  it('does not take the search results for the folder when putting a file back', async () => {
    const { fl } = setup('/a?q=kw', { listing: listingOf('/a', [obj('f.txt')]) })
    await tick()
    fl.openFile('/a/f.txt', { fromFolder: false }) // a hit in the searched folder
    fl.setGuard(() => Promise.resolve(false))
    history.back() // back onto the results, refused
    await popped()
    expect(location.pathname).toBe('/a/f.txt')
    fl.setGuard(() => true)
    const back = vi.spyOn(history, 'back')
    fl.closeFile()
    expect(back).not.toHaveBeenCalled()
    expect(location.pathname + location.search).toBe('/a')
  })

  it('puts a file back after a refused leave without asking the server again', async () => {
    history.pushState(null, '', '/x')
    const { fl, get } = setup('/b/f.txt', { get: async () => got('f.txt') })
    await tick()
    expect(fl.place().file).toBe('/b/f.txt')
    fl.setGuard(() => Promise.resolve(false))
    history.back()
    await popped()
    expect(location.pathname).toBe('/b/f.txt')
    expect(fl.place()).toMatchObject({ folder: '/b', file: '/b/f.txt' })
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('goes back only once when asked to close again before the way back lands', async () => {
    const { fl } = await start()
    fl.openFile('/a/f.txt', { fromFolder: true })
    const back = vi.spyOn(history, 'back')
    fl.closeFile()
    fl.closeFile() // Esc pressed twice, or Esc and then ×
    expect(back).toHaveBeenCalledTimes(1)
    await popped()
    expect(fl.place()).toEqual({ folder: '/a', file: null })
    fl.openFile('/a/g.txt', { fromFolder: true })
    fl.closeFile()
    expect(back).toHaveBeenCalledTimes(2)
  })

  it('opens the file already shown only once', async () => {
    const { fl } = await start()
    const push = vi.spyOn(history, 'pushState')
    fl.openFile('/a/f.txt', { fromFolder: true })
    fl.openFile('/a/f.txt', { fromFolder: true }) // a double Enter
    expect(push).toHaveBeenCalledTimes(1)
  })
})

describe('afterViewer', () => {
  it('keeps the selection when the cursor is already on the file shown last', () => {
    expect(afterViewer({ selected: new Set(['a', 'b']), anchor: 'a', cursor: 'b' }, 'b')).toBeNull()
    expect(afterViewer({ selected: new Set(), anchor: null, cursor: 'b' }, 'b')).toBeNull()
  })

  it('otherwise selects the file shown last, which takes the cursor', () => {
    expect(afterViewer({ selected: new Set(['a']), anchor: 'a', cursor: 'a' }, 'c')).toEqual({ t: 'click', name: 'c' })
    expect(afterViewer(emptySel, 'c')).toEqual({ t: 'click', name: 'c' })
  })
})
