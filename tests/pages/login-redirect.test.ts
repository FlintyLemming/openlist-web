import { afterEach, describe, expect, it, vi } from 'vitest'
import { get } from '~/api/http'
import { goRedirect } from '~/pages/login/flow'
import { initRouter, loc, navigate, refOf, route } from '~/state/router'
import { setToken } from '~/state/session'

afterEach(() => vi.unstubAllGlobals())

// F02: the seeded file name (spec §7.2) has a '?' in it.
const FILE = '/本地存储/特殊字符/a b#c?d%e+f&g.txt'

describe('the login redirect keeps names with ? # % + & in them (F02)', () => {
  it('round-trips the address through ?redirect=', () => {
    initRouter('/')
    navigate(FILE, { query: { pwd: 'pw1' } })
    const ref = refOf(loc())
    navigate('/@login', { query: { redirect: ref } })
    goRedirect(loc().query)
    expect(loc().path).toBe(FILE)
    expect(loc().query.get('pwd')).toBe('pw1')
  })

  it('a folder with ? in its name keeps its ?pwd=', () => {
    initRouter('/')
    navigate('/dir?x/sub', { query: { pwd: 'pw1' } })
    navigate('/@login', { query: { redirect: refOf(loc()) } })
    goRedirect(loc().query)
    expect(loc().path).toBe('/dir?x/sub')
    expect(loc().query.get('pwd')).toBe('pw1')
  })

  it('a 401 sends the login page a redirect that leads back to the file', async () => {
    initRouter('/')
    navigate(FILE)
    setToken('t')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ code: 401, message: 'token is invalidated', data: null }))))
    await get('/fs/get')
    expect(route().name).toBe('login')
    goRedirect(loc().query)
    expect(loc().path).toBe(FILE)
  })

  it('still reads a plain (unencoded) redirect', () => {
    initRouter('/')
    navigate('/@login', { query: { redirect: '/影视?q=1' } })
    goRedirect(loc().query)
    expect(loc().path).toBe('/影视')
    expect(loc().query.get('q')).toBe('1')
  })
})
