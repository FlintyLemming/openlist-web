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
