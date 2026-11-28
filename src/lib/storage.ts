export function readJSON<T>(key: string, fallback: T, store?: Storage): T {
  try {
    const raw = (store ?? localStorage).getItem(key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

export function writeJSON(key: string, value: unknown, store?: Storage): void {
  try {
    ;(store ?? localStorage).setItem(key, JSON.stringify(value))
  } catch {
    // quota exceeded or storage unavailable: ignore
  }
}
