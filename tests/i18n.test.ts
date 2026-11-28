import { describe, expect, it } from 'vitest'
import { detectLocale, setLocale, t, type DictKey } from '~/i18n'

describe('i18n', () => {
  it('detects locale', () => {
    expect(detectLocale('zh-TW', null)).toBe('zh-CN')
    expect(detectLocale('en-US', null)).toBe('en')
    expect(detectLocale('en-US', 'zh-CN')).toBe('zh-CN')
    expect(detectLocale('fr', 'xx')).toBe('en')
  })
  it('interpolates and falls back to the key', async () => {
    await setLocale('zh-CN')
    expect(t('status.total', { n: 12 })).toBe('共 12 个项目')
    expect(t('no.such.key' as DictKey)).toBe('no.such.key')
    expect(document.documentElement.lang).toBe('zh-CN')
  })
  it('switches to en and persists', async () => {
    await setLocale('en')
    expect(t('status.total', { n: 1 })).toBe('1 items')
    expect(localStorage.getItem('olw.locale')).toBe('"en"')
    await setLocale('zh-CN')
  })
})
