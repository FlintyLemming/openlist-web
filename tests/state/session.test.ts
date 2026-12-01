import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boot, clearToken, hasPerm, isAdmin, isGuest, onAccountReset, Perm, permBit, setting, settingBool, settingNum, setToken, token } from '~/state/session'
import { initRouter, loc, navigate, route } from '~/state/router'
import { get } from '~/api/http'

const ok = (data: unknown) => ({ code: 200, message: 'success', data })
function mockFetch(routes: Record<string, unknown>) {
  const f = vi.fn(async (url: string) => {
    const path = new URL(url).pathname.replace(/^.*\/api/, '')
    return new Response(JSON.stringify(routes[path] ?? { code: 404, message: 'nf', data: null }))
  })
  vi.stubGlobal('fetch', f)
  return f
}

afterEach(() => vi.unstubAllGlobals())

describe('hasPerm', () => {
  it('checks role and bits', () => {
    expect(hasPerm({ role: 2, permission: 0 }, Perm.Remove)).toBe(true)
    expect(hasPerm({ role: 0, permission: 1 << 7 }, Perm.Remove)).toBe(true)
    expect(hasPerm({ role: 0, permission: 0 }, Perm.Remove)).toBe(false)
  })
})

describe('permBit', () => {
  it('reads the raw permission bit even for admins, and is false when signed out', async () => {
    mockFetch({
      '/public/settings': ok({}),
      '/public/init_status': ok({ initialized: true }),
      '/me': ok({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }),
    })
    await boot()
    expect(permBit(Perm.OfflineDownload)).toBe(false)

    mockFetch({
      '/public/settings': ok({}),
      '/public/init_status': ok({ initialized: true }),
      '/me': ok({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 1 << 2, disabled: false }),
    })
    await boot()
    expect(permBit(Perm.OfflineDownload)).toBe(true)

    mockFetch({
      '/public/settings': ok({}),
      '/public/init_status': ok({ initialized: true }),
      '/me': { code: 401, message: 'no', data: null },
    })
    await boot()
    expect(permBit(Perm.OfflineDownload)).toBe(false)
  })
})

describe('boot', () => {
  beforeEach(() => clearToken())
  it('tolerates 503 settings and reports uninitialized', async () => {
    mockFetch({
      '/public/settings': { code: 503, message: 'loading', data: null },
      '/public/init_status': ok({ initialized: false }),
      '/me': { code: 401, message: 'guest disabled', data: null },
    })
    const r = await boot()
    expect(r).toEqual({ initialized: false, meStatus: 'unauthorized' })
    expect(setting('site_title')).toBe('')
  })
  it('loads guest user and settings', async () => {
    mockFetch({
      '/public/settings': ok({ site_title: 'X', n: '5', flag: 'true' }),
      '/public/init_status': ok({ initialized: true }),
      '/me': ok({ id: 2, username: 'guest', base_path: '/', role: 1, permission: 0, disabled: false }),
    })
    const r = await boot()
    expect(r).toEqual({ initialized: true, meStatus: 'ok' })
    expect(isGuest()).toBe(true)
    expect(isAdmin()).toBe(false)
    expect(setting('site_title')).toBe('X')
    expect(settingNum('n', 1)).toBe(5)
    expect(settingNum('missing', 9)).toBe(9)
    expect(settingBool('flag')).toBe(true)
  })
  const meGuest = ok({ id: 2, username: 'guest', base_path: '/', role: 1, permission: 0, disabled: false })
  it('reports a 500 settings response as an error', async () => {
    mockFetch({
      '/public/settings': { code: 500, message: 'db down', data: null },
      '/public/init_status': ok({ initialized: true }),
      '/me': meGuest,
    })
    expect(await boot()).toEqual({ initialized: true, meStatus: 'error', error: 'db down' })
  })
  it('reports a settings network failure as an error', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('/public/settings')) throw new Error('offline')
      const path = new URL(url).pathname.replace(/^.*\/api/, '')
      return new Response(JSON.stringify(path === '/me' ? meGuest : ok({ initialized: true })))
    })
    // The http client words a failed connection in the UI's language (the browser's own text is English).
    expect(await boot()).toEqual({ initialized: true, meStatus: 'error', error: '无法连接到服务器' })
  })
  it('treats 503 settings as no error and leaves settings empty', async () => {
    mockFetch({
      '/public/settings': { code: 503, message: 'loading', data: null },
      '/public/init_status': ok({ initialized: true }),
      '/me': meGuest,
    })
    expect(await boot()).toEqual({ initialized: true, meStatus: 'ok' })
  })
  it('reports other /me failures as error', async () => {
    mockFetch({
      '/public/settings': ok({}),
      '/public/init_status': ok({ initialized: true }),
      '/me': { code: 500, message: 'boom', data: null },
    })
    expect(await boot()).toEqual({ initialized: true, meStatus: 'error', error: 'boom' })
  })
})

describe('token and 401 handling', () => {
  it('stores the token', () => {
    setToken('abc')
    expect(token()).toBe('abc')
    expect(localStorage.getItem('token')).toBe('abc')
    clearToken()
    expect(localStorage.getItem('token')).toBeNull()
  })
  it('clearing it leaves a token another tab has signed in with since', () => {
    setToken('mine')
    localStorage.setItem('token', 'theirs') // one token per browser: the other tab's sign-in replaced it
    clearToken()
    expect(token()).toBe('')
    expect(localStorage.getItem('token')).toBe('theirs')
    localStorage.removeItem('token')
  })
  it('redirects to login with the current location on 401', async () => {
    history.replaceState(null, '', '/files/a?x=1')
    initRouter('/')
    setToken('t')
    mockFetch({ '/fs/list': { code: 401, message: 'expired', data: null } })
    await get('/fs/list')
    expect(token()).toBe('')
    expect(route().name).toBe('login')
    expect(loc().query.get('redirect')).toBe('/files/a?x=1')
  })
  it('does not redirect from the login route', async () => {
    navigate('/@login')
    await new Promise((r) => setTimeout(r, 1100))
    mockFetch({ '/fs/list': { code: 401, message: 'expired', data: null } })
    await get('/fs/list')
    expect(loc().path).toBe('/@login')
    expect(loc().query.get('redirect')).toBeNull()
  })
})

describe('boot with a token the backend refuses (F03, F50)', () => {
  const GUEST = { id: 2, username: 'guest', base_path: '/', role: 1, permission: 0, disabled: false }
  /** /me answers 401 to any token (a restart invalidated them all); without one it is the guest, or 401 when disabled. */
  function backend(guest: boolean) {
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url).pathname.replace(/^.*\/api/, '')
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization
      const body = path === '/me'
        ? auth ? { code: 401, message: 'token is invalidated', data: null } : guest ? ok(GUEST) : { code: 401, message: 'Guest user is disabled, login please', data: null }
        : path === '/public/init_status' ? ok({ initialized: true }) : ok({})
      return new Response(JSON.stringify(body))
    })
    vi.stubGlobal('fetch', f)
    return f
  }

  it('clears the token, drops the account state and comes back as the guest', async () => {
    const dropped = vi.fn()
    onAccountReset(dropped)
    setToken('stale')
    const f = backend(true)
    expect(await boot()).toEqual({ initialized: true, meStatus: 'ok' })
    expect(isGuest()).toBe(true)
    expect(token()).toBe('')
    expect(localStorage.getItem('token')).toBeNull()
    expect(dropped).toHaveBeenCalled()
    expect(f.mock.calls.filter((c) => String(c[0]).endsWith('/api/me'))).toHaveLength(2)
  })

  it('reports unauthorized when the guest is disabled, with the token gone (no loop on reload)', async () => {
    setToken('stale')
    backend(false)
    expect(await boot()).toEqual({ initialized: true, meStatus: 'unauthorized' })
    expect(token()).toBe('')
    expect(await boot()).toEqual({ initialized: true, meStatus: 'unauthorized' })
  })
})
