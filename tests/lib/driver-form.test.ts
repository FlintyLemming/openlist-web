import { describe, expect, it } from 'vitest'
import type { DriverInfo, DriverItem, Storage } from '~/api/storage'
import {
  buildInitialStorage,
  coerceDefault,
  normalizeFieldType,
  parseAddition,
  serializeStorage,
  validateStorageForm,
} from '~/lib/driver-form'

const item = (over: Partial<DriverItem> & Pick<DriverItem, 'name' | 'type'>): DriverItem => ({
  default: '',
  options: '',
  required: false,
  help: '',
  ...over,
})

const sampleInfo: DriverInfo = {
  common: [
    item({ name: 'mount_path', type: 'string', required: true }),
    item({ name: 'order', type: 'number', default: '0' }),
    item({ name: 'cache_expiration', type: 'number', default: '30', required: true }),
    item({ name: 'webdav_policy', type: 'select', options: '302_redirect,use_proxy_url,native_proxy', default: '302_redirect', required: true }),
    item({ name: 'disable_index', type: 'bool', default: 'false', required: true }),
  ],
  additional: [
    item({ name: 'root_folder_path', type: 'string', default: '/', required: true }),
    item({ name: 'thumbnail', type: 'bool', default: 'false', required: true }),
    item({ name: 'retry_count', type: 'int64', default: '3' }),
    item({ name: 'rate_limit', type: 'float64', default: '1.5' }),
    item({ name: 'api_key', type: 'string', required: true }),
  ],
  config: {
    name: 'Local',
    local_sort: true,
    only_proxy: true,
    no_cache: false,
    no_upload: false,
    need_ms: false,
    default_root: '/',
    alert: '',
    only_indices: false,
    prefer_proxy: false,
  },
}

const existingStorage = (over: Partial<Storage> = {}): Storage => ({
  id: 3,
  mount_path: '/local',
  order: 2,
  driver: 'Local',
  cache_expiration: 60,
  custom_cache_policies: '',
  status: 'work',
  addition: JSON.stringify({ legacy_opt: 'keep', root_folder_path: '/a', thumbnail: true, api_key: 'sec' }),
  remark: 'note',
  modified: '2026-12-01T00:00:00Z',
  disabled: false,
  disable_index: false,
  enable_sign: true,
  seed_policy: 'inherit',
  order_by: '',
  order_direction: '',
  extract_folder: '',
  web_proxy: false,
  webdav_policy: 'native_proxy',
  proxy_range: false,
  down_proxy_url: '',
  disable_proxy_sign: false,
  ...over,
})

describe('driver-form pure helpers', () => {
  it('normalizeFieldType maps Go native and OpenList types accurately', () => {
    for (const t of ['int', 'int8', 'int32', 'int64', 'uint', 'uint64', 'number']) {
      expect(normalizeFieldType(t), t).toBe('number')
    }
    for (const t of ['float', 'float32', 'float64']) {
      expect(normalizeFieldType(t), t).toBe('float')
    }
    for (const t of ['bool', 'boolean']) {
      expect(normalizeFieldType(t), t).toBe('bool')
    }
    expect(normalizeFieldType('select')).toBe('select')
    expect(normalizeFieldType('text')).toBe('text')
    expect(normalizeFieldType('string')).toBe('string')
    expect(normalizeFieldType('custom_weird_type')).toBe('string')
  })

  it('coerceDefault coerces bool, number, float, and string defaults', () => {
    expect(coerceDefault(item({ name: 'a', type: 'bool', default: 'true' }))).toBe(true)
    expect(coerceDefault(item({ name: 'a', type: 'bool', default: '' }))).toBe(false)
    expect(coerceDefault(item({ name: 'a', type: 'bool', default: 'false' }))).toBe(false)
    expect(coerceDefault(item({ name: 'n', type: 'number', default: '30' }))).toBe(30)
    expect(coerceDefault(item({ name: 'n', type: 'int64', default: '' }))).toBe(0)
    expect(coerceDefault(item({ name: 'f', type: 'float64', default: '1.5' }))).toBe(1.5)
    expect(coerceDefault(item({ name: 'f', type: 'float', default: '' }))).toBe(0)
    expect(coerceDefault(item({ name: 's', type: 'string', default: '/data' }))).toBe('/data')
  })

  it('parseAddition handles empty or malformed JSON safely', () => {
    expect(parseAddition('')).toEqual({})
    expect(parseAddition('{bad')).toEqual({})
    expect(parseAddition('[]')).toEqual({})
    expect(parseAddition('{"a":1}')).toEqual({ a: 1 })
  })

  it('buildInitialStorage and serializeStorage preserve unknown keys in addition when editing', () => {
    const existing = existingStorage()
    const init = buildInitialStorage(sampleInfo, existing)
    expect(init.common.id).toBe(3)
    expect(init.common.enable_sign).toBe(true)
    expect(init.addition.legacy_opt).toBe('keep')
    expect(init.addition.root_folder_path).toBe('/a')
    expect(init.addition.retry_count).toBe(3)
    expect(init.addition.rate_limit).toBe(1.5)

    const saved = serializeStorage(
      { ...init.common, remark: 'updated' },
      { ...init.addition, root_folder_path: '/b', retry_count: '5', rate_limit: '2.25' },
      sampleInfo,
    )
    const parsed = JSON.parse(saved.addition) as Record<string, unknown>
    expect(parsed.legacy_opt).toBe('keep')
    expect(parsed.root_folder_path).toBe('/b')
    expect(parsed.retry_count).toBe(5)
    expect(parsed.rate_limit).toBe(2.25)
    expect(parsed.thumbnail).toBe(true)
    expect(saved.remark).toBe('updated')
    expect(saved.enable_sign).toBe(true)
  })

  it('validateStorageForm rejects empty or non-slash mount_path and missing required common/additional fields', () => {
    const init = buildInitialStorage(sampleInfo)
    const errs1 = validateStorageForm(init.common, init.addition, sampleInfo)
    expect(errs1.mount_path).toBeTruthy()
    expect(errs1.api_key).toBeTruthy()
    // Required booleans with false default must NOT fail validation
    expect(errs1.disable_index).toBeUndefined()
    expect(errs1.thumbnail).toBeUndefined()

    const errs2 = validateStorageForm(
      { ...init.common, mount_path: 'no-leading-slash', webdav_policy: '' as Storage['webdav_policy'] },
      { ...init.addition, root_folder_path: '   ', api_key: 'ok' },
      sampleInfo,
    )
    expect(errs2.mount_path).toBeTruthy()
    expect(errs2.webdav_policy).toBeTruthy()
    expect(errs2.root_folder_path).toBeTruthy()
    expect(errs2.api_key).toBeUndefined()

    const errs3 = validateStorageForm(
      { ...init.common, mount_path: '/valid' },
      { ...init.addition, root_folder_path: '/data', api_key: 'ok' },
      sampleInfo,
    )
    expect(errs3).toEqual({})
  })
})
