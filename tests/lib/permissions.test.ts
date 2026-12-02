import { describe, expect, it } from 'vitest'
import { hasBit, PERM_GROUPS, summarizePermissions, toggleBit } from '~/lib/permissions'
import { Perm } from '~/state/session'

describe('permissions helpers', () => {
  it('PERM_GROUPS defines 6 exact groups covering bits 0..15 with no duplicates or gaps', () => {
    expect(PERM_GROUPS.map((g) => g.id)).toEqual(['browse', 'transfer', 'write', 'webdav', 'ftp', 'archive'])
    expect(PERM_GROUPS).toEqual([
      { id: 'browse', bits: [Perm.SeeHides, Perm.AccessWithoutPassword] },
      { id: 'transfer', bits: [Perm.OfflineDownload, Perm.Share, Perm.CustomShareId] },
      { id: 'write', bits: [Perm.Write, Perm.Rename, Perm.Move, Perm.Copy, Perm.Remove] },
      { id: 'webdav', bits: [Perm.WebdavRead, Perm.WebdavManage] },
      { id: 'ftp', bits: [Perm.FtpRead, Perm.FtpManage] },
      { id: 'archive', bits: [Perm.ReadArchives, Perm.Decompress] },
    ])

    const flat = PERM_GROUPS.flatMap((g) => [...g.bits])
    expect(flat).toHaveLength(16)
    expect(new Set(flat).size).toBe(16)
    expect([...flat].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15])
  })

  it('hasBit and toggleBit set/clear individual bits including 14 and 15 without affecting others', () => {
    let mask = 0
    mask = toggleBit(mask, Perm.SeeHides, true)
    mask = toggleBit(mask, Perm.Write, true)
    mask = toggleBit(mask, Perm.Share, true)
    mask = toggleBit(mask, Perm.CustomShareId, true)

    expect(mask).toBe((1 << 0) | (1 << 3) | (1 << 14) | (1 << 15))
    expect(hasBit(mask, Perm.SeeHides)).toBe(true)
    expect(hasBit(mask, Perm.Write)).toBe(true)
    expect(hasBit(mask, Perm.Share)).toBe(true)
    expect(hasBit(mask, Perm.CustomShareId)).toBe(true)
    expect(hasBit(mask, Perm.Rename)).toBe(false)
    expect(hasBit(mask, Perm.Decompress)).toBe(false)

    // Clearing bit 14 leaves 0, 3, 15 intact
    mask = toggleBit(mask, Perm.Share, false)
    expect(hasBit(mask, Perm.Share)).toBe(false)
    expect(hasBit(mask, Perm.SeeHides)).toBe(true)
    expect(hasBit(mask, Perm.Write)).toBe(true)
    expect(hasBit(mask, Perm.CustomShareId)).toBe(true)

    // Clearing bit 15 and idempotent clear on unset bit
    mask = toggleBit(mask, Perm.CustomShareId, false)
    mask = toggleBit(mask, Perm.Rename, false)
    expect(mask).toBe((1 << 0) | (1 << 3))
  })

  it('summarizePermissions handles admin, none, 3 bits, 4 bits, and 6-bit truncation with more(6)', () => {
    const label = (p: Perm) => `p${p}`
    const copy = { all: 'ALL', none: 'NONE', more: (n: number) => `(+${n})` }

    expect(summarizePermissions({ role: 2, permission: 0 }, label, copy)).toBe('ALL')
    expect(summarizePermissions({ role: 0, permission: 0 }, label, copy)).toBe('NONE')

    const three = (1 << Perm.SeeHides) | (1 << Perm.AccessWithoutPassword) | (1 << Perm.OfflineDownload)
    expect(summarizePermissions({ role: 0, permission: three }, label, copy)).toBe('p0 · p1 · p2')

    const four = three | (1 << Perm.Share)
    expect(summarizePermissions({ role: 0, permission: four }, label, copy)).toBe('p0 · p1 · p2 · p14')

    const six =
      (1 << Perm.Write) |
      (1 << Perm.Rename) |
      (1 << Perm.Move) |
      (1 << Perm.Copy) |
      (1 << Perm.Remove) |
      (1 << Perm.WebdavRead)
    expect(summarizePermissions({ role: 0, permission: six }, label, copy)).toBe('p3 · p4 · p5 · p6 (+6)')
  })
})
