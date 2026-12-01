import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Folder passwords belong to the account that unlocked them. Another tab can sign out and sign someone else in (one token
// per browser); a reload here then boots as that account, and nothing reset this tab's olw.pwd on the way.
const ok = (data: unknown) => ({ code: 200, message: 'success', data })
const ADMIN = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }
const TESTER = { id: 3, username: 'tester', base_path: '/', role: 0, permission: 248, disabled: false }
const GUEST = { id: 2, username: 'guest', base_path: '/', role: 1, permission: 0, disabled: false }

/** /me by token: 'A' and 'A2' are the admin's, 'B' the tester's, no token the guest. */
function backend() {
  const f = vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname.replace(/^.*\/api/, '')
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? ''
    const body =
      path === '/public/settings' ? ok({}) :
      path === '/public/init_status' ? ok({ initialized: true }) :
      path === '/me' ? ok(auth === 'B' ? TESTER : auth ? ADMIN : GUEST) :
      path === '/fs/list' ? ok({ content: [], total: 0, readme: '', header: '', write: false, provider: 'Local' }) :
      ok(null)
    return new Response(JSON.stringify(body))
  })
  vi.stubGlobal('fetch', f)
  return f
}

/** The page loads (again) in this tab: the modules start afresh with what the browser kept in its storages. */
async function load() {
  vi.resetModules()
  return { ...(await import('~/state/session')), ...(await import('~/state/files')) }
}

/** Account A (the admin) unlocks /本地存储/加密 in this tab. */
async function unlockAsAdmin() {
  localStorage.setItem('token', 'A')
  const s = await load()
  await s.boot()
  expect(s.me()?.username).toBe('admin')
  s.setStoredPassword('/本地存储/加密', 'pw1')
  expect(s.storedPasswordFor('/本地存储/加密/秘密.txt')).toBe('pw1')
}

const SECRET = '/本地存储/加密'

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('folder passwords belong to the account that unlocked them', () => {
  it('a reload after another tab signed in as someone else drops them, and the new account never sends them', async () => {
    const f = backend()
    await unlockAsAdmin()
    localStorage.setItem('token', 'B') // the other tab: A signs out, B signs in
    const s = await load()
    expect(s.storedPasswordFor(SECRET)).toBe('') // not handed out before boot has said who this is either
    await s.boot()
    expect(s.me()?.username).toBe('tester')
    expect(s.storedPasswordFor(SECRET)).toBe('')
    expect(sessionStorage.getItem('olw.pwd')).toBeNull()
    await s.dir.open(SECRET)
    const list = f.mock.calls.filter(([u]) => String(u).endsWith('/api/fs/list'))
    expect(list).toHaveLength(1)
    expect(JSON.parse(String(list[0]![1]!.body)).password).toBe('')
  })

  it('the same when the other tab fell back to the guest', async () => {
    backend()
    await unlockAsAdmin()
    localStorage.removeItem('token') // the other tab signed A out
    const s = await load()
    await s.boot()
    expect(s.isGuest()).toBe(true)
    expect(s.storedPasswordFor(SECRET)).toBe('')
    expect(sessionStorage.getItem('olw.pwd')).toBeNull()
  })

  it('keeps them when the same account signed in again there (a new token)', async () => {
    backend()
    await unlockAsAdmin()
    localStorage.setItem('token', 'A2')
    const s = await load()
    await s.boot()
    expect(s.storedPasswordFor(`${SECRET}/子目录`)).toBe('pw1')
  })

  it('a table kept in memory (storage blocked) is dropped the same way when boot finds another account', async () => {
    backend()
    const s = await load()
    const denied = () => {
      throw new DOMException('Access is denied', 'SecurityError')
    }
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(denied)
    s.setToken('A')
    await s.boot()
    s.setStoredPassword(SECRET, 'pw1')
    expect(s.storedPasswordFor(SECRET)).toBe('pw1')
    s.setToken('B')
    await s.boot()
    expect(s.storedPasswordFor(SECRET)).toBe('')
    s.setToken('A')
    await s.boot()
    expect(s.storedPasswordFor(SECRET)).toBe('') // dropped, not merely hidden from B
  })
})
