import { createSignal } from 'solid-js'
import { createLazyDict, locale, type Locale } from '~/i18n'

export type DriversDict = Record<string, unknown>

type AlertLevel = 'info' | 'success' | 'warning' | 'danger'
const ALERT_LEVELS = new Set<string>(['info', 'success', 'warning', 'danger'])

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const asString = (v: unknown): string => (typeof v === 'string' ? v : '')
const isAlertLevel = (v: string): v is AlertLevel => ALERT_LEVELS.has(v)

const cache: Partial<Record<Locale, DriversDict>> = {}
const [loadedDicts, setLoadedDicts] = createSignal<Partial<Record<Locale, DriversDict>>>({})
const inflight = new Map<Locale, Promise<DriversDict>>()

function importLocaleDict(l: Locale): Promise<DriversDict> {
  const mod = l === 'zh-CN' ? import('./drivers-zh-CN.json') : import('./drivers-en.json')
  return mod.then((m) => (m.default ?? m) as DriversDict)
}

function fetchLocaleDict(l: Locale): Promise<DriversDict> {
  const cached = cache[l]
  if (cached) return Promise.resolve(cached)
  let p = inflight.get(l)
  if (!p) {
    p = importLocaleDict(l)
      .then((d) => {
        cache[l] = d
        setLoadedDicts((prev) => ({ ...prev, [l]: d }))
        return d
      })
      .finally(() => {
        inflight.delete(l)
      })
    inflight.set(l, p)
  }
  return p
}

// Register with src/i18n so `setLocale()` preloads the target locale's driver
// dictionary before switching the reactive `locale()` signal.
const localeHook = createLazyDict<never>({
  'zh-CN': () => fetchLocaleDict('zh-CN').then(() => ({}) as Record<never, string>),
  en: () => fetchLocaleDict('en').then(() => ({}) as Record<never, string>),
})

export function humanizeField(name: string): string {
  const s = name.replace(/[_-]+/g, ' ').trim()
  return s ? s[0]!.toUpperCase() + s.slice(1) : ''
}

/** Reactive accessor for the active locale's driver dictionary, falling back to the other loaded locale if unavailable. */
export function driversDict(): DriversDict | null {
  const m = loadedDicts()
  const l = locale()
  return m[l] ?? m[l === 'zh-CN' ? 'en' : 'zh-CN'] ?? null
}

/** Preloads the driver dictionary for `l` (or the current/desired locale) and keeps it synced across `setLocale()` calls. */
export function ensureDriversDict(l?: Locale): Promise<void> {
  return localeHook.ensure(l)
}

/** Lazily loads and caches the driver dictionary for `l` (defaulting to the current locale) into its own dynamic chunk. */
export async function loadDriversDict(l?: Locale): Promise<DriversDict> {
  await localeHook.ensure(l)
  const target = l ?? locale()
  return cache[target] ?? fetchLocaleDict(target)
}

export function driverDisplayName(dict: DriversDict | null, driver: string): string {
  const names = isRecord(dict?.drivers) ? dict.drivers : null
  return asString(names?.[driver]) || humanizeField(driver)
}

export function driverFieldLabel(dict: DriversDict | null, driver: string, field: string): string {
  const entry = isRecord(dict?.[driver]) ? dict[driver] : null
  return asString(entry?.[field]) || humanizeField(field)
}

export function driverFieldHelp(dict: DriversDict | null, driver: string, field: string, backendHelp: string): string {
  const entry = isRecord(dict?.[driver]) ? dict[driver] : null
  return asString(entry?.[`${field}-tips`]) || backendHelp
}

export function driverOptionLabel(dict: DriversDict | null, driver: string, field: string, opt: string): string {
  const entry = isRecord(dict?.[driver]) ? dict[driver] : null
  const raw = entry?.[`${field}s`]
  const opts = isRecord(raw) ? raw : null
  return asString(opts?.[opt]) || humanizeField(opt)
}

export function parseDriverAlert(
  dict: DriversDict | null,
  driver: string,
  rawAlert: string,
): { level: AlertLevel; message: string } | null {
  const raw = rawAlert.trim()
  if (!raw) return null
  const cfg = isRecord(dict?.config) ? dict.config : null
  const dCfg = isRecord(cfg?.[driver]) ? cfg[driver] : null
  const dictAlert = asString(dCfg?.alert).trim()
  const sep = raw.indexOf('|')
  if (sep !== -1) {
    const head = raw.slice(0, sep).trim()
    const tail = raw.slice(sep + 1).trim()
    if (isAlertLevel(head)) {
      const message = dictAlert || tail
      return message ? { level: head, message } : null
    }
    return { level: 'info', message: raw }
  }
  if (isAlertLevel(raw)) {
    return dictAlert ? { level: raw, message: dictAlert } : null
  }
  return { level: 'info', message: raw }
}
