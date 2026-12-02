import { afterEach, describe, expect, it } from 'vitest'
import { setLocale } from '~/i18n'
import { ensureManageDict, tm, type ManageKey } from '~/pages/manage/i18n'
import { enManage } from '~/pages/manage/i18n/en'
import { zhManage } from '~/pages/manage/i18n/zh-CN'
import { commonFieldHelp } from '~/pages/manage/storages/DynamicField'

afterEach(async () => {
  await setLocale('zh-CN')
})

describe('manage lazy i18n dictionary', () => {
  it('keeps zhManage and enManage keys identical', () => {
    expect(Object.keys(enManage).sort()).toEqual(Object.keys(zhManage).sort())
  })

  it('resolves every key across n = 0, 1, 2 in both locales with no leftover plural syntax', async () => {
    const keys = Object.keys(zhManage) as ManageKey[]
    for (const l of ['zh-CN', 'en'] as const) {
      await ensureManageDict(l)
      await setLocale(l)
      for (const k of keys) {
        for (const n of [0, 1, 2]) {
          expect(tm(k, { n, k: n }), `${l} ${k} n=${n}`).not.toMatch(/\{\w+\|/)
        }
      }
    }
    await setLocale('en')
    expect(tm('mg.total_items', { n: 0 })).toBe('0 items')
    expect(tm('mg.total_items', { n: 1 })).toBe('1 item')
    expect(tm('mg.total_items', { n: 2 })).toBe('2 items')
  })

  it('resolves localized help for all 7 common storage fields and falls back cleanly for unknown fields', async () => {
    const fields = [
      'mount_path',
      'order',
      'cache_expiration',
      'custom_cache_policies',
      'proxy_range',
      'disable_proxy_sign',
      'seed_policy',
    ] as const

    await ensureManageDict('zh-CN')
    await setLocale('zh-CN')
    const zhHelps: Record<string, string> = {}
    for (const f of fields) {
      const text = commonFieldHelp(f, 'raw fallback')
      expect(text.trim().length, `zh-CN ${f}`).toBeGreaterThan(0)
      expect(text, `zh-CN ${f}`).not.toBe('raw fallback')
      expect(text, `zh-CN ${f}`).not.toContain('storage.field.')
      zhHelps[f] = text
    }
    expect(commonFieldHelp('unknown_field', 'server help')).toBe('server help')
    expect(commonFieldHelp('unknown_field')).toBe('')

    await ensureManageDict('en')
    await setLocale('en')
    for (const f of fields) {
      const text = commonFieldHelp(f, 'raw fallback')
      expect(text.trim().length, `en ${f}`).toBeGreaterThan(0)
      expect(text, `en ${f}`).not.toBe(zhHelps[f])
      expect(text, `en ${f}`).not.toContain('storage.field.')
    }
    expect(commonFieldHelp('mount_path')).toBe('The path you want to mount to, it is unique and cannot be repeated')
    expect(commonFieldHelp('seed_policy')).toBe('Override automatic transfer-seed generation for this storage')
    expect(commonFieldHelp('unknown_field', 'server help')).toBe('server help')
  })

  it('uses localized search engine label in Chinese indexes.not_enabled copy', async () => {
    await ensureManageDict('zh-CN')
    await setLocale('zh-CN')
    expect(tm('indexes.not_enabled')).toContain('数据库（全文）')
    expect(tm('indexes.not_enabled')).not.toContain('database')
  })
})
