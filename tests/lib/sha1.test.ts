// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { sha1, sha1Sync, toHex } from '~/lib/sha1'

const hex = async (s: string) => toHex(await sha1(new TextEncoder().encode(s)))

describe('sha1', () => {
  it('matches known SHA-1 vectors and agrees between sync and WebCrypto', async () => {
    expect(await hex('abc')).toBe('a9993e364706816aba3e25717850c26c9cd0d89d')
    expect(await hex('')).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709')
    expect(await hex('The quick brown fox jumps over the lazy dog')).toBe('2fd4e1c67a2d28fced849ee1bb76e7391b93eb12')
    const big = new Uint8Array(1_000_003).map((_, i) => (i * 31) & 255)
    expect(toHex(sha1Sync(big))).toBe(toHex(await sha1(big)))
  })
})
