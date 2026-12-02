import { afterEach, describe, expect, it } from 'vitest'
import { setLocale } from '~/i18n'
import { ensureManageDict, tm, type ManageKey } from '~/pages/manage/i18n'
import { enManage } from '~/pages/manage/i18n/en'
import { zhManage } from '~/pages/manage/i18n/zh-CN'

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
})
