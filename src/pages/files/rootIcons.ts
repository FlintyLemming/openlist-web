import { createEffect, createSignal, untrack } from 'solid-js'
import { normalizePath } from '~/lib/path'
import { account, isAdmin, onAccountReset } from '~/state/session'

export const NAS_DRIVERS: ReadonlySet<string> = new Set(['Local', 'SMB', 'FTP', 'SFTP', 'WebDav', 'Alias', 'Virtual'])

export function storageIconKind(driver: string): 'nas' | 'cloud' {
  return NAS_DRIVERS.has(driver) ? 'nas' : 'cloud'
}

const [icons, setIcons] = createSignal<Record<string, 'nas' | 'cloud'>>({})
const [ver, setVer] = createSignal(0)
let loadedKey: string | null = null
let gen = 0

onAccountReset(() => {
  gen++
  loadedKey = null
  setIcons({})
})

/** Forces the next admin FolderTree mount (or active effect) to re-fetch storage root icons. */
export function invalidateRootIcons(): void {
  gen++
  loadedKey = null
  setVer((v) => v + 1)
}

async function load(who: string, key: string): Promise<void> {
  if (loadedKey === key) return
  loadedKey = key
  const mine = ++gen
  try {
    // Dynamic import keeps ~/api/storage out of the initial entry chunk (Phase 3 zero-leak rule).
    const { storageList } = await import('~/api/storage')
    const r = await storageList()
    if (mine !== gen || account() !== who) return
    if (r.code !== 200 || !r.data) return
    const next: Record<string, 'nas' | 'cloud'> = {}
    for (const s of r.data.content ?? []) {
      const name = normalizePath(s.mount_path).slice(1)
      if (name && !name.includes('/')) next[name] = storageIconKind(s.driver)
    }
    setIcons(next)
  } catch {
    // Keep default 'nas' icons silently on failure.
  }
}

/** Resolves NAS vs cloud root icons for FolderTree; only admins trigger the lazy storage list request. */
export function useRootIcons(): (name: string) => 'nas' | 'cloud' {
  createEffect(() => {
    const v = ver()
    const admin = isAdmin()
    const who = account()
    if (!admin) return
    untrack(() => void load(who, `${who}#${v}`))
  })
  return (name: string) => icons()[name] ?? 'nas'
}
