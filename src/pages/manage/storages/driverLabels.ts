export type DriversDict = Record<string, unknown>

type AlertLevel = 'info' | 'success' | 'warning' | 'danger'
const ALERT_LEVELS = new Set<string>(['info', 'success', 'warning', 'danger'])

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const asString = (v: unknown): string => (typeof v === 'string' ? v : '')
const isAlertLevel = (v: string): v is AlertLevel => ALERT_LEVELS.has(v)

let dictPromise: Promise<DriversDict> | null = null

export function humanizeField(name: string): string {
  const s = name.replace(/[_-]+/g, ' ').trim()
  return s ? s[0]!.toUpperCase() + s.slice(1) : ''
}

/** Lazily loads the ported OpenList-Frontend English driver dictionary into its own dynamic chunk. */
export function loadDriversDict(): Promise<DriversDict> {
  if (!dictPromise) {
    dictPromise = import('./drivers-en.json')
      .then((m) => (m.default ?? m) as DriversDict)
      .catch((err) => {
        dictPromise = null
        throw err
      })
  }
  return dictPromise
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
      const message = tail || dictAlert
      return message ? { level: head, message } : null
    }
    return { level: 'info', message: raw }
  }
  if (isAlertLevel(raw)) {
    return dictAlert ? { level: raw, message: dictAlert } : null
  }
  return { level: 'info', message: raw }
}
