import { describe, expect, it } from 'vitest'
import driversEn from '~/pages/manage/storages/drivers-en.json'
import driversZh from '~/pages/manage/storages/drivers-zh-CN.json'

type JsonRecord = Record<string, unknown>

const isRecord = (v: unknown): v is JsonRecord => typeof v === 'object' && v !== null && !Array.isArray(v)

describe('drivers-zh-CN.json parity with drivers-en.json', () => {
  it('maintains 100% recursive key parity and valid string leaves', () => {
    let leafCount = 0

    const walk = (enNode: JsonRecord, zhNode: JsonRecord, path: string[]) => {
      const enKeys = Object.keys(enNode).sort()
      const zhKeys = Object.keys(zhNode).sort()
      expect(zhKeys, `keys at ${path.join('.') || '<root>'}`).toEqual(enKeys)

      for (const key of enKeys) {
        const nextPath = [...path, key]
        const loc = nextPath.join('.')
        const enVal = enNode[key]
        const zhVal = zhNode[key]

        if (isRecord(enVal)) {
          expect(isRecord(zhVal), `expected object at ${loc}`).toBe(true)
          walk(enVal, zhVal as JsonRecord, nextPath)
        } else {
          leafCount++
          expect(typeof enVal, `en leaf at ${loc}`).toBe('string')
          expect(typeof zhVal, `zh leaf at ${loc}`).toBe('string')

          const enStr = enVal as string
          const zhStr = zhVal as string
          if (key === '' && enStr === '') {
            // Empty-option sentinel (e.g. cloudflare_imgbed.largeChannelTypes[""])
            expect(zhStr, `empty-option sentinel at ${loc}`).toBe('')
          } else {
            expect(enStr.trim().length, `non-empty en leaf at ${loc}`).toBeGreaterThan(0)
            expect(zhStr.trim().length, `non-empty zh leaf at ${loc}`).toBeGreaterThan(0)
          }
        }
      }
    }

    walk(driversEn as JsonRecord, driversZh as JsonRecord, [])
    expect(leafCount).toBe(1356)
  })

  it('translates all tips and config alerts into Simplified Chinese', () => {
    const hasChinese = /[\u4e00-\u9fff]/

    const walk = (node: JsonRecord, path: string[]) => {
      for (const [key, val] of Object.entries(node)) {
        const nextPath = [...path, key]
        const loc = nextPath.join('.')
        if (isRecord(val)) {
          walk(val, nextPath)
        } else if (typeof val === 'string') {
          if (key.endsWith('-tips') || (path[0] === 'config' && key === 'alert')) {
            expect(val, `expected Chinese translation at ${loc}`).toMatch(hasChinese)
          }
        }
      }
    }

    walk(driversZh as JsonRecord, [])
  })

  it('includes OnedriveAPP SharePoint fields in both locales and keeps CtFile English clean', () => {
    const enApp = driversEn.OnedriveAPP as Record<string, unknown>
    const zhApp = driversZh.OnedriveAPP as Record<string, unknown>
    for (const k of ['is_sharepoint', 'is_sharepoint-tips', 'site_id', 'site_id-tips']) {
      expect(typeof enApp[k], `en OnedriveAPP.${k}`).toBe('string')
      expect((enApp[k] as string).trim().length).toBeGreaterThan(0)
      expect(typeof zhApp[k], `zh OnedriveAPP.${k}`).toBe('string')
      expect((zhApp[k] as string).trim().length).toBeGreaterThan(0)
    }

    expect(driversEn.CtFile['session-tips']).not.toMatch(/[\u4e00-\u9fff]/)
    expect(driversZh.CtFile['session-tips']).toMatch(/[\u4e00-\u9fff]/)
  })
})
