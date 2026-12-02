import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLazyDict, locale, setLocale } from '~/i18n'

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

beforeEach(async () => {
  await setLocale('zh-CN')
})

afterEach(async () => {
  await setLocale('zh-CN')
})

describe('createLazyDict', () => {
  it('triggers no loader until ensure() is called', async () => {
    const zhLoader = vi.fn(async () => ({ k: '共 {n} 项' }))
    const enLoader = vi.fn(async () => ({ k: '{n} {n|item|items}' }))
    const d = createLazyDict({ 'zh-CN': zhLoader, en: enLoader })

    expect(zhLoader).not.toHaveBeenCalled()
    expect(enLoader).not.toHaveBeenCalled()
    expect(d.has('k')).toBe(false)
    expect(d.t('k', { n: 1 })).toBe('k')

    await setLocale('en')
    expect(zhLoader).not.toHaveBeenCalled()
    expect(enLoader).not.toHaveBeenCalled()
  })

  it('loads only the requested locale on ensure() and formats strings', async () => {
    const zhLoader = vi.fn(async () => ({ k: '共 {n} 项' }))
    const enLoader = vi.fn(async () => ({ k: '{n} {n|item|items}' }))
    const d = createLazyDict({ 'zh-CN': zhLoader, en: enLoader })

    await d.ensure('zh-CN')
    expect(zhLoader).toHaveBeenCalledTimes(1)
    expect(enLoader).not.toHaveBeenCalled()
    expect(d.has('k')).toBe(true)
    expect(d.has('missing')).toBe(false)
    expect(d.t('k', { n: 1 })).toBe('共 1 项')
  })

  it('waits for active lazy dicts before flipping locale() on setLocale("en") with zero key flicker', async () => {
    const enDef = deferred<Record<'k', string>>()
    const zhLoader = vi.fn(async () => ({ k: '共 {n} 项' }))
    const enLoader = vi.fn(() => enDef.promise)
    const d = createLazyDict({ 'zh-CN': zhLoader, en: enLoader })

    await d.ensure('zh-CN')
    expect(d.t('k', { n: 1 })).toBe('共 1 项')

    const switching = setLocale('en')
    try {
      await Promise.resolve()
      await Promise.resolve()
      // English loader has started, but locale() must NOT flip until it resolves
      expect(enLoader).toHaveBeenCalledTimes(1)
      expect(locale()).toBe('zh-CN')
      expect(d.t('k', { n: 1 })).toBe('共 1 项')

      enDef.resolve({ k: '{n} {n|item|items}' })
      await switching

      expect(locale()).toBe('en')
      expect(d.t('k', { n: 1 })).toBe('1 item')
      expect(d.t('k', { n: 0 })).toBe('0 items')
      expect(d.t('k', { n: 2 })).toBe('2 items')
    } finally {
      enDef.resolve({ k: '{n} {n|item|items}' })
      await switching.catch(() => {})
    }
  })
})
