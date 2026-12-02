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

  it('loads desired locale when ensure() is called mid-flight during setLocale("en") with zero raw keys', async () => {
    const slowEn = deferred<Record<'s', string>>()
    const slow = createLazyDict({ 'zh-CN': async () => ({ s: '慢' }), en: () => slowEn.promise })
    await slow.ensure('zh-CN')

    const lateDefaultEn = deferred<Record<'k', string>>()
    const lateDefault = createLazyDict({ 'zh-CN': async () => ({ k: '默' }), en: () => lateDefaultEn.promise })
    const lateExplicitEn = deferred<Record<'k', string>>()
    const lateExplicit = createLazyDict({ 'zh-CN': async () => ({ k: '显' }), en: () => lateExplicitEn.promise })

    const switching = setLocale('en')
    try {
      await Promise.resolve()
      expect(locale()).toBe('zh-CN')

      const p1 = lateDefault.ensure()
      const p2 = lateExplicit.ensure('zh-CN')

      slowEn.resolve({ s: 'slow' })
      await Promise.resolve()
      await Promise.resolve()
      expect(locale()).toBe('zh-CN')

      lateDefaultEn.resolve({ k: 'Default EN' })
      lateExplicitEn.resolve({ k: 'Explicit EN' })
      await Promise.all([switching, p1, p2])

      expect(locale()).toBe('en')
      expect(lateDefault.t('k')).toBe('Default EN')
      expect(lateExplicit.t('k')).toBe('Explicit EN')
    } finally {
      slowEn.resolve({ s: 'slow' })
      lateDefaultEn.resolve({ k: 'Default EN' })
      lateExplicitEn.resolve({ k: 'Explicit EN' })
      await switching.catch(() => {})
    }
  })

  it('completes core setLocale("en") even when an active lazy dict loader rejects and falls back to an already-loaded dict', async () => {
    const enLoader = vi.fn().mockRejectedValueOnce(new Error('chunk failed')).mockResolvedValue({ k: 'Recovered' })
    const flaky = createLazyDict({ 'zh-CN': async () => ({ k: '中文' }), en: enLoader })
    await flaky.ensure('zh-CN')

    await expect(setLocale('en')).resolves.toBeUndefined()
    expect(locale()).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(flaky.has('k')).toBe(true)
    expect(flaky.t('k')).toBe('中文')

    await flaky.ensure('en')
    expect(flaky.t('k')).toBe('Recovered')
  })

  it('falls back to loaded en dict with English plural rules when zh-CN fails to load', async () => {
    await setLocale('en')
    const zhLoader = vi.fn().mockRejectedValueOnce(new Error('chunk failed')).mockResolvedValue({ k: '共 {n} 项' })
    const flaky = createLazyDict({
      'zh-CN': zhLoader,
      en: async () => ({ k: '{n} {n|item|items}' }),
    })
    await flaky.ensure('en')

    await expect(setLocale('zh-CN')).resolves.toBeUndefined()
    expect(locale()).toBe('zh-CN')
    expect(flaky.has('k')).toBe(true)
    expect(flaky.t('k', { n: 1 })).toBe('1 item')
    expect(flaky.t('k', { n: 2 })).toBe('2 items')
  })
})
