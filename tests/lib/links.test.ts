import { describe, expect, it } from 'vitest'
import { directUrl, fillUrlTemplate, proxyUrl } from '~/lib/links'

describe('links', () => {
  it('directUrl', () => {
    expect(directUrl({ apiBase: 'http://h', userBasePath: '/' }, '/影视/a b.mkv', 's1')).toBe('http://h/d/%E5%BD%B1%E8%A7%86/a%20b.mkv?sign=s1')
    expect(directUrl({ apiBase: 'http://h/list', userBasePath: '/user' }, '/a.txt', '')).toBe('http://h/list/d/user/a.txt')
  })
  it('proxyUrl', () => {
    expect(proxyUrl({ apiBase: 'http://h', userBasePath: '/' }, '/a.txt', 's')).toBe('http://h/p/a.txt?sign=s')
  })
  it('fillUrlTemplate', () => {
    expect(fillUrlTemplate('iina://weblink?url=$edurl', { url: 'u', durl: 'http://h/d/a?sign=1', name: 'a' })).toBe('iina://weblink?url=http%3A%2F%2Fh%2Fd%2Fa%3Fsign%3D1')
    expect(fillUrlTemplate('https://v/?src=$e_url&n=$name', { url: 'http://h/p/x.docx', durl: '', name: 'x.docx' })).toBe('https://v/?src=http%3A%2F%2Fh%2Fp%2Fx.docx&n=x.docx')
    expect(fillUrlTemplate('$b_url', { url: 'http://h/a', durl: '', name: '' })).toBe(btoa('http://h/a'))
  })
  it('fillUrlTemplate applies operators in reverse order', () => {
    expect(fillUrlTemplate('$be_url', { url: 'a b', durl: '', name: '' })).toBe(btoa(encodeURIComponent('a b')))
  })
  it('fillUrlTemplate does not interpret $ in values', () => {
    expect(fillUrlTemplate('x/$name', { url: '', durl: '', name: "a$&b" })).toBe('x/a$&b')
  })
})
