import { describe, expect, it } from 'vitest'
import { enShare } from '~/i18n/en.share'
import { zhShare } from '~/i18n/zh-CN.share'
import { expiresAt, randomCode, SHARE_ID_MAX, shareFiles, shareLink, shareText, validShareId } from '~/lib/share'

describe('share rules', () => {
  it('validates custom share IDs (ASCII word chars, hyphens, Han script, up to 64 runes)', () => {
    expect(SHARE_ID_MAX).toBe(64)
    expect(['p2-自定义_1', 'abc', 'x'.repeat(64), '中'.repeat(64), '𠀀'.repeat(64)].map(validShareId)).toEqual([
      true,
      true,
      true,
      true,
      true,
    ])
    expect(['', 'a b', 'a/b', 'é', 'a.b', '🎬', 'x'.repeat(65), '中'.repeat(65), '𠀀'.repeat(65)].map(validShareId)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ])
  })

  it('generates five-character alphanumeric access codes', () => {
    expect(randomCode(() => 0)).toBe('AAAAA')
    expect(randomCode(() => 0.9999)).toBe('99999')
    expect(randomCode()).toMatch(/^[A-Za-z0-9]{5}$/)
  })

  it('computes RFC 3339 expiry timestamps', () => {
    const now = new Date('2026-12-01T00:00:00.000Z')
    expect((['never', '1d', '7d', '30d'] as const).map((e) => expiresAt(e, now))).toEqual([
      null,
      '2026-12-02T00:00:00.000Z',
      '2026-12-08T00:00:00.000Z',
      '2026-12-31T00:00:00.000Z',
    ])
    expect(expiresAt('custom', now, '2027-01-02T03:04')).toBe('2027-01-02T03:04:00.000Z')
    expect(expiresAt('custom', now, '')).toBeNull()
    expect(expiresAt('custom', now)).toBeNull()
    expect(expiresAt('custom', now, 'not-a-date')).toBeNull()
  })

  it('builds absolute backend paths for shared files', () => {
    expect(shareFiles('/', '/a', ['x', 'y'])).toEqual(['/a/x', '/a/y'])
    expect(shareFiles('/home/u', '/a', ['x'])).toEqual(['/home/u/a/x'])
  })

  it('builds encoded share page links keeping @ unencoded', () => {
    expect(shareLink('http://h', '/', 'VBmIstNM')).toBe('http://h/@s/VBmIstNM')
    expect(shareLink('http://h', '/list', '中文')).toBe('http://h/list/@s/%E4%B8%AD%E6%96%87')
  })

  it('formats plain-text share summary with or without an access code', () => {
    const tr = (k: 'share.text_link' | 'share.text_code', p: Record<string, string>) =>
      k === 'share.text_link' ? `链接：${p.link}` : `提取码：${p.pwd}`
    expect(shareText('http://h/@s/a', 'x1Y2z', tr)).toBe('链接：http://h/@s/a\n提取码：x1Y2z')
    expect(shareText('http://h/@s/a', '', tr)).toBe('链接：http://h/@s/a')
  })
})

describe('share i18n dictionaries', () => {
  it('keeps exact key parity between zh-CN.share and en.share', () => {
    const zhKeys = Object.keys(zhShare).sort()
    const enKeys = Object.keys(enShare).sort()
    expect(enKeys).toEqual(zhKeys)
    expect(zhKeys.length).toBeGreaterThanOrEqual(20)
    for (const k of zhKeys) {
      expect(k.startsWith('share.')).toBe(true)
      expect(zhShare[k as keyof typeof zhShare].length).toBeGreaterThan(0)
      expect(enShare[k as keyof typeof enShare].length).toBeGreaterThan(0)
    }
  })

  it('uses expected Task 24 plural and copy templates', () => {
    expect(zhShare['share.more_files']).toBe('…等共 {n} 项')
    expect(enShare['share.more_files']).toBe('… {n} {n|item|items} in all')
    expect(zhShare['share.text_link']).toBe('链接：{link}')
    expect(zhShare['share.text_code']).toBe('提取码：{pwd}')
    expect(enShare['share.text_link']).toBe('Link: {link}')
    expect(enShare['share.text_code']).toBe('Code: {pwd}')
  })
})
