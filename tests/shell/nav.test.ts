import { describe, expect, it } from 'vitest'
import { navItems, TRANSFER_SUBS, transferRedirect } from '~/shell/nav'

describe('nav & transfer route guard', () => {
  it('builds top-bar items according to guest status and badge count', () => {
    expect(navItems({ guest: true, badge: 5 }).map((i) => i.id)).toEqual(['files'])
    expect(navItems({ guest: false, badge: 3 }).map((i) => [i.id, i.href, i.icon, i.badge])).toEqual([
      ['files', '/', 'folder', undefined],
      ['transfer', '/@transfer', 'transfer', 3],
    ])
  })

  it('guards transfer sub-routes for guests, non-admins and unknown paths', () => {
    expect(TRANSFER_SUBS).toEqual(['', 'all', 'offline', 'upload', 'copy', 'decompress', 'downloaders'])
    expect(transferRedirect('', { guest: true, admin: false })).toBe('/@login')
    expect(transferRedirect('downloaders', { guest: false, admin: false })).toBe('/@transfer')
    expect(transferRedirect('downloaders', { guest: false, admin: true })).toBeNull()
    expect(
      ['', 'all', 'offline', 'upload', 'copy', 'decompress'].map((s) =>
        transferRedirect(s, { guest: false, admin: false }),
      ),
    ).toEqual([null, null, null, null, null, null])
    expect(transferRedirect('bogus', { guest: false, admin: true })).toBe('/@transfer')
    expect(transferRedirect('offline/x', { guest: false, admin: true })).toBe('/@transfer')
  })
})
