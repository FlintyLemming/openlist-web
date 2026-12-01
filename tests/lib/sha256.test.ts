import { describe, expect, it } from 'vitest'
import { sha256Sync } from '~/lib/sha256'
import { toHex } from '~/lib/sha1'

const enc = (s: string) => new TextEncoder().encode(s)

describe('sha256Sync', () => {
  it('matches SHA-256 test vectors', () => {
    expect(toHex(sha256Sync(enc('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(toHex(sha256Sync(enc('')))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  })
})
