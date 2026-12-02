import type { DriverInfo, DriverItem, Storage } from '~/api/storage'

export type FieldKind = 'string' | 'number' | 'float' | 'bool' | 'text' | 'select'

export function normalizeFieldType(raw: string): FieldKind {
  const t = raw.trim().toLowerCase()
  if (t === 'number' || /^u?int(8|16|32|64)?$/.test(t)) return 'number'
  if (t === 'float' || t === 'float32' || t === 'float64') return 'float'
  if (t === 'bool' || t === 'boolean') return 'bool'
  if (t === 'select') return 'select'
  if (t === 'text') return 'text'
  return 'string'
}

export function coerceDefault(item: DriverItem): string | number | boolean {
  const kind = normalizeFieldType(item.type)
  const raw = item.default ?? ''
  if (kind === 'bool') return raw.trim().toLowerCase() === 'true'
  if (kind === 'number') {
    const n = Number.parseInt(raw, 10)
    return Number.isFinite(n) ? n : 0
  }
  if (kind === 'float') {
    const n = Number.parseFloat(raw)
    return Number.isFinite(n) ? n : 0
  }
  return raw
}

export function parseAddition(raw: string): Record<string, unknown> {
  if (!raw || !raw.trim()) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return { ...(parsed as Record<string, unknown>) }
    }
  } catch {
    // ignore malformed addition JSON
  }
  return {}
}

function defaultStorage(driver: string): Storage {
  return {
    id: 0,
    mount_path: '',
    order: 0,
    driver,
    cache_expiration: 30,
    custom_cache_policies: '',
    status: '',
    addition: '{}',
    remark: '',
    modified: '',
    disabled: false,
    disable_index: false,
    enable_sign: false,
    seed_policy: 'inherit',
    order_by: '',
    order_direction: '',
    extract_folder: '',
    web_proxy: false,
    webdav_policy: '302_redirect',
    proxy_range: false,
    down_proxy_url: '',
    disable_proxy_sign: false,
  }
}

export function buildInitialStorage(
  info: DriverInfo,
  existing?: Storage,
): { common: Storage; addition: Record<string, unknown> } {
  const common: Storage = existing ? { ...defaultStorage(existing.driver), ...existing } : defaultStorage(info.config.name)
  if (!existing) {
    const bag = common as unknown as Record<string, unknown>
    for (const item of info.common) {
      bag[item.name] = coerceDefault(item)
    }
  }
  const addition = existing ? parseAddition(existing.addition) : {}
  for (const item of info.additional) {
    if (addition[item.name] === undefined) {
      addition[item.name] = coerceDefault(item)
    }
  }
  return { common, addition }
}

function coerceValue(item: DriverItem, val: unknown): string | number | boolean {
  const kind = normalizeFieldType(item.type)
  if (kind === 'bool') return Boolean(val)
  if (kind === 'number') {
    const n = typeof val === 'number' ? Math.trunc(val) : Number.parseInt(String(val ?? ''), 10)
    return Number.isFinite(n) ? n : 0
  }
  if (kind === 'float') {
    const n = typeof val === 'number' ? val : Number.parseFloat(String(val ?? ''))
    return Number.isFinite(n) ? n : 0
  }
  return val == null ? '' : String(val)
}

export function serializeStorage(common: Storage, addition: Record<string, unknown>, info: DriverInfo): Storage {
  const out: Storage = { ...common, mount_path: (common.mount_path ?? '').trim() }
  const commonBag = out as unknown as Record<string, unknown>
  for (const item of info.common) {
    if (item.name === 'mount_path') continue
    if (commonBag[item.name] !== undefined) {
      commonBag[item.name] = coerceValue(item, commonBag[item.name])
    }
  }
  // Preserve every unknown key in addition alongside known driver fields.
  const nextAdd: Record<string, unknown> = { ...addition }
  for (const item of info.additional) {
    nextAdd[item.name] = coerceValue(item, nextAdd[item.name])
  }
  out.addition = JSON.stringify(nextAdd)
  return out
}

function isMissing(item: DriverItem, val: unknown): boolean {
  const kind = normalizeFieldType(item.type)
  if (kind === 'bool') return val === undefined || val === null
  if (kind === 'number' || kind === 'float') {
    if (val === '' || val === null || val === undefined) return true
    const n = typeof val === 'number' ? val : Number(val)
    return !Number.isFinite(n)
  }
  return typeof val !== 'string' ? val == null : val.trim() === ''
}

export function validateStorageForm(
  common: Storage,
  addition: Record<string, unknown>,
  info: DriverInfo,
): Record<string, string> {
  const errors: Record<string, string> = {}
  const mp = (common.mount_path ?? '').trim()
  if (!mp) errors.mount_path = 'required'
  else if (!mp.startsWith('/')) errors.mount_path = 'mount_path_slash'

  const commonBag = common as unknown as Record<string, unknown>
  for (const item of info.common) {
    if (!item.required || item.name === 'mount_path') continue
    if (isMissing(item, commonBag[item.name])) errors[item.name] = 'required'
  }
  for (const item of info.additional) {
    if (!item.required) continue
    if (isMissing(item, addition[item.name])) errors[item.name] = 'required'
  }
  return errors
}
