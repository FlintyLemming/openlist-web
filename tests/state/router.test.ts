import { beforeEach, describe, expect, it } from 'vitest'
import { back, hrefFor, initRouter, loc, matchRoute, navigate, parseLocation, route } from '~/state/router'

describe('router pure functions', () => {
  it('parses locations', () => {
    const l = parseLocation('/list', '/list/%E5%BD%B1%E8%A7%86/a%20b', '?q=x')
    expect(l.path).toBe('/影视/a b')
    expect(l.query.get('q')).toBe('x')
    expect(parseLocation('/list', '/list', '').path).toBe('/')
    expect(parseLocation('/', '/', '').path).toBe('/')
  })
  it('parses and builds awkward paths', () => {
    const p = '/特殊字符/a b#c?d%e+f&g.txt'
    expect(parseLocation('/', hrefFor('/', p), '').path).toBe(p)
  })
  it('matches routes', () => {
    expect(matchRoute('/@s/abc/d/e')).toEqual({ name: 'share', params: { sid: 'abc', path: '/d/e' } })
    expect(matchRoute('/@s/abc')).toEqual({ name: 'share', params: { sid: 'abc', path: '/' } })
    expect(matchRoute('/@sx').name).toBe('files')
    expect(matchRoute('/@login').name).toBe('login')
    expect(matchRoute('/@init').name).toBe('init')
    expect(matchRoute('/@dev/gallery').name).toBe('dev')
    expect(matchRoute('/@manage/storages/3')).toEqual({ name: 'manage', params: { sub: 'storages/3' } })
    expect(matchRoute('/@transfer')).toEqual({ name: 'transfer', params: { sub: '' } })
    expect(matchRoute('/影视')).toEqual({ name: 'files', params: { path: '/影视' } })
  })
  it('builds hrefs', () => {
    expect(hrefFor('/list', '/a#b', { q: '1', x: undefined })).toBe('/list/a%23b?q=1')
    expect(hrefFor('/', '/')).toBe('/')
    expect(hrefFor('/list', '/')).toBe('/list')
  })
})

describe('router navigation', () => {
  beforeEach(() => history.replaceState(null, '', '/'))
  it('navigates under a base path and follows popstate', async () => {
    history.replaceState(null, '', '/list/x')
    initRouter('/list')
    expect(loc().path).toBe('/x')
    navigate('/@login', { query: { redirect: '/x?a=1' } })
    expect(location.pathname + location.search).toBe('/list/@login?redirect=%2Fx%3Fa%3D1')
    expect(route().name).toBe('login')
    expect(loc().query.get('redirect')).toBe('/x?a=1')
    navigate('/y', { replace: true })
    expect(route()).toEqual({ name: 'files', params: { path: '/y' } })
    navigate('/z')
    back()
    await new Promise((r) => setTimeout(r, 50))
    expect(loc().path).toBe('/y')
  })
})

describe('a base path that needs percent-encoding (F05)', () => {
  const at = (href: string) => new URL(href, 'http://h').pathname // what location.pathname reads after the browser encodes
  it('strips a non-ASCII base path from the encoded address', () => {
    expect(parseLocation('/网盘', '/%E7%BD%91%E7%9B%98/%E6%9C%AC%E5%9C%B0%E5%AD%98%E5%82%A8', '').path).toBe('/本地存储')
    expect(parseLocation('/网盘', '/%E7%BD%91%E7%9B%98', '').path).toBe('/')
    expect(parseLocation('/网盘', '/%E7%BD%91%E7%9B%98/', '').path).toBe('/')
    expect(matchRoute(parseLocation('/网盘', '/%E7%BD%91%E7%9B%98/@login', '').path).name).toBe('login')
    expect(parseLocation('/网盘', '/%E7%BD%91%E7%9B%98x/a', '').path).toBe('/网盘x/a') // only a whole segment is the base
  })
  it('strips a base path with a space', () => {
    expect(parseLocation('/my files', '/my%20files/a', '').path).toBe('/a')
    expect(parseLocation('/my files', '/my%20files', '').path).toBe('/')
  })
  it('builds encoded hrefs that read back as the same path', () => {
    expect(hrefFor('/网盘', '/本地存储')).toBe('/%E7%BD%91%E7%9B%98/%E6%9C%AC%E5%9C%B0%E5%AD%98%E5%82%A8')
    expect(hrefFor('/my files', '/')).toBe('/my%20files')
    for (const [base, p] of [['/网盘', '/本地存储/a b'], ['/my files', '/x?y#z'], ['/my files', '/']] as const) {
      expect(parseLocation(base, at(hrefFor(base, p)), '').path).toBe(p)
    }
  })
  it('navigates under such a base path', () => {
    history.replaceState(null, '', '/%E7%BD%91%E7%9B%98/%E5%BD%B1%E8%A7%86')
    initRouter('/网盘')
    expect(loc().path).toBe('/影视')
    navigate('/a b')
    expect(location.pathname).toBe('/%E7%BD%91%E7%9B%98/a%20b')
    expect(loc().path).toBe('/a b')
    initRouter('/')
  })
})

describe('navigating to the address already shown (F18)', () => {
  beforeEach(() => {
    history.replaceState(null, '', '/a/b')
    initRouter('/')
  })

  it('adds no history entry, so Back leaves the folder at once', () => {
    const n = history.length
    navigate('/a/b') // the bold last crumb, the highlighted tree node
    navigate('/a/b/') // the same folder, written differently
    expect(history.length).toBe(n)
    expect(loc().path).toBe('/a/b')
  })

  it('still goes there when the query differs (leaving a search or a page)', () => {
    history.replaceState(null, '', '/a/b?q=x')
    initRouter('/')
    const n = history.length
    navigate('/a/b')
    expect(history.length).toBe(n + 1)
    expect(loc().query.has('q')).toBe(false)
  })
})
