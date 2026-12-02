import { describe, expect, it } from 'vitest'
import {
  generateS3KeyPair,
  parseS3Buckets,
  serializeS3Buckets,
  validateS3Buckets,
} from '~/lib/s3-buckets'

describe('s3-buckets helpers', () => {
  it('parseS3Buckets handles empty string, valid arrays, and rejects malformed or non-bucket JSON', () => {
    expect(parseS3Buckets('')).toEqual({ ok: true, buckets: [] })
    expect(parseS3Buckets('   ')).toEqual({ ok: true, buckets: [] })
    expect(parseS3Buckets('[{"name":"b1","path":"/a"}]')).toEqual({
      ok: true,
      buckets: [{ name: 'b1', path: '/a' }],
    })

    for (const bad of ['{bad', '{}', '[1]', '[{"name":123,"path":"/a"}]', '[{"name":"b1"}]', 'null']) {
      const res = parseS3Buckets(bad)
      expect(res.ok, bad).toBe(false)
      if (!res.ok) expect(res.error.length, bad).toBeGreaterThan(0)
    }
  })

  it('validateS3Buckets rejects empty name, empty path, and duplicate names', () => {
    expect(validateS3Buckets([])).toBeNull()
    expect(validateS3Buckets([{ name: 'media', path: '/media' }, { name: 'docs', path: '/docs' }])).toBeNull()
    expect(validateS3Buckets([{ name: '', path: '/a' }])).toBe('empty_name')
    expect(validateS3Buckets([{ name: '   ', path: '/a' }])).toBe('empty_name')
    expect(validateS3Buckets([{ name: 'b1', path: '' }])).toBe('empty_path')
    expect(validateS3Buckets([{ name: 'b1', path: '   ' }])).toBe('empty_path')
    expect(validateS3Buckets([{ name: 'b1', path: '/a' }, { name: 'b1', path: '/b' }])).toBe('duplicate_name')
  })

  it('serializeS3Buckets round-trips cleanly through parseS3Buckets', () => {
    const list = [
      { name: 'alpha', path: '/a' },
      { name: 'beta', path: '/b/c' },
    ]
    const raw = serializeS3Buckets(list)
    expect(parseS3Buckets(raw)).toEqual({ ok: true, buckets: list })
  })

  it('generateS3KeyPair emits 20-char accessKeyId (15B base64) and 40-char secretAccessKey (30B base64)', () => {
    const random = generateS3KeyPair()
    expect(random.accessKeyId).toHaveLength(20)
    expect(random.secretAccessKey).toHaveLength(40)
    expect(random.accessKeyId).toMatch(/^[A-Za-z0-9+/]{20}$/)
    expect(random.secretAccessKey).toMatch(/^[A-Za-z0-9+/]{40}$/)

    const det = generateS3KeyPair((buf) => {
      for (let i = 0; i < buf.length; i++) buf[i] = i + 1
    })
    expect(det.accessKeyId).toBe(btoa(String.fromCharCode(...Array.from({ length: 15 }, (_, i) => i + 1))))
    expect(det.secretAccessKey).toBe(btoa(String.fromCharCode(...Array.from({ length: 30 }, (_, i) => i + 1))))
  })
})
