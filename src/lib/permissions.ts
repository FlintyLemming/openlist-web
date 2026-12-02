import type { User } from '~/api/types'
import { Perm } from '~/state/session'

export interface PermGroup {
  id: 'browse' | 'transfer' | 'write' | 'webdav' | 'ftp' | 'archive'
  bits: readonly Perm[]
}

/** All 16 OpenList v4.2.10 user permission bits grouped per spec §13.3. */
export const PERM_GROUPS: readonly PermGroup[] = [
  { id: 'browse', bits: [Perm.SeeHides, Perm.AccessWithoutPassword] },
  { id: 'transfer', bits: [Perm.OfflineDownload, Perm.Share, Perm.CustomShareId] },
  { id: 'write', bits: [Perm.Write, Perm.Rename, Perm.Move, Perm.Copy, Perm.Remove] },
  { id: 'webdav', bits: [Perm.WebdavRead, Perm.WebdavManage] },
  { id: 'ftp', bits: [Perm.FtpRead, Perm.FtpManage] },
  { id: 'archive', bits: [Perm.ReadArchives, Perm.Decompress] },
] as const

export function hasBit(mask: number, p: Perm): boolean {
  return ((mask >>> p) & 1) === 1
}

export function toggleBit(mask: number, p: Perm, on: boolean): number {
  const bit = 1 << p
  return on ? (mask | bit) >>> 0 : (mask & ~bit) >>> 0
}

const ROLE_ADMIN = 2
const SUMMARY_MAX = 4

export function summarizePermissions(
  u: Pick<User, 'role' | 'permission'>,
  label: (p: Perm) => string,
  copy: { all: string; none: string; more: (n: number) => string },
): string {
  if (u.role === ROLE_ADMIN) return copy.all
  const labels: string[] = []
  for (const group of PERM_GROUPS) {
    for (const bit of group.bits) {
      if (hasBit(u.permission, bit)) labels.push(label(bit))
    }
  }
  if (labels.length === 0) return copy.none
  if (labels.length <= SUMMARY_MAX) return labels.join(' · ')
  return `${labels.slice(0, SUMMARY_MAX).join(' · ')} ${copy.more(labels.length)}`
}
