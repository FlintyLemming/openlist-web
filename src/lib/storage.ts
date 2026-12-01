/**
 * Which store: localStorage by default, 'session' for sessionStorage, or a Storage object (tests). The globals are only
 * touched inside the helpers' try: a browser that blocks site data throws on merely reading them.
 */
export type Store = Storage | 'session'

const resolve = (store?: Store): Storage => (store === 'session' ? sessionStorage : store ?? localStorage)

export function readJSON<T>(key: string, fallback: T, store?: Store): T {
  try {
    const raw = resolve(store).getItem(key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

/** False when the value could not be kept (quota exceeded or storage unavailable). */
export function writeJSON(key: string, value: unknown, store?: Store): boolean {
  try {
    resolve(store).setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function removeKey(key: string, store?: Store): void {
  try {
    resolve(store).removeItem(key)
  } catch {
    // storage unavailable: nothing was kept there
  }
}
