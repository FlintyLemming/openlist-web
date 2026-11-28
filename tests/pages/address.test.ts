import { describe, expect, it } from 'vitest'
import { parseTypedPath } from '~/pages/files/AddressBar'

describe('parseTypedPath', () => {
  it('trims, merges slashes, adds leading slash, drops trailing slash', () => {
    expect(parseTypedPath('  本地存储//影视/ ')).toBe('/本地存储/影视')
  })
  it('empty is root', () => {
    expect(parseTypedPath('')).toBe('/')
  })
})
