import { joinPath, normalizePath } from '~/lib/path'
import { pickFolder } from '~/ui/FolderPicker'

/** Maps a server-absolute path into the user's base_path scope (falls back to '/' if outside). */
export function toUserPath(serverPath: string, base: string): string {
  const b = normalizePath(base || '/')
  const p = normalizePath(serverPath || '/')
  if (b === '/') return p
  if (p === b) return '/'
  if (p.startsWith(b + '/')) return p.slice(b.length)
  return '/'
}

/** Maps a path scoped under the user's base_path back to a server-absolute path. */
export function toServerPath(userPath: string, base: string): string {
  const b = normalizePath(base || '/')
  const u = normalizePath(userPath || '/')
  if (b === '/') return u
  if (u === '/') return b
  return joinPath(b, u)
}

/** Opens the folder picker in the user's scope and returns the chosen server-absolute path. */
export async function pickServerFolder(o: { title: string; initial: string; base: string }): Promise<string | null> {
  const picked = await pickFolder({ title: o.title, initial: toUserPath(o.initial, o.base) })
  return picked === null ? null : toServerPath(picked, o.base)
}
