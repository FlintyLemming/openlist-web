import { describe, expect, it } from 'vitest'
import {
  MANAGE_SUBS,
  manageRedirect,
  navItems,
  parseManageSub,
  SETTING_GROUPS,
  TRANSFER_SUBS,
  transferRedirect,
} from '~/shell/nav'

describe('nav & transfer route guard', () => {
  it('builds top-bar items according to guest, admin, and badge count', () => {
    expect(navItems({ guest: true, admin: false, badge: 5 }).map((i) => i.id)).toEqual(['files'])
    expect(navItems({ guest: false, admin: false, badge: 3 }).map((i) => [i.id, i.href, i.icon, i.badge])).toEqual([
      ['files', '/', 'folder', undefined],
      ['transfer', '/@transfer', 'transfer', 3],
    ])
    expect(navItems({ guest: false, admin: true, badge: 2 }).map((i) => [i.id, i.href, i.icon, i.badge])).toEqual([
      ['files', '/', 'folder', undefined],
      ['transfer', '/@transfer', 'transfer', 2],
      ['manage', '/@manage', 'gear', undefined],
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

describe('manage route parser & guard', () => {
  it('exports SETTING_GROUPS and static MANAGE_SUBS and parses valid sub-routes', () => {
    expect(SETTING_GROUPS).toEqual(['site', 'style', 'preview', 'global', 'sso', 'ldap', 's3', 'ftp', 'traffic'])
    expect(MANAGE_SUBS).toContain('')
    expect(MANAGE_SUBS).toContain('shares')
    expect(MANAGE_SUBS).toContain('settings/site')
    expect(parseManageSub('')).toEqual({ page: 'profile' })
    expect(parseManageSub('storages/42')).toEqual({ page: 'storage-edit', id: 42 })
    expect(parseManageSub('settings/traffic')).toEqual({ page: 'settings', group: 'traffic' })
    expect(parseManageSub('storages/0')).toBeNull()
    expect(parseManageSub('storages/abc')).toBeNull()
    expect(parseManageSub('settings/media')).toBeNull()
    expect(parseManageSub('bogus')).toBeNull()
  })

  it('redirects guests to /@login for any manage sub-route', () => {
    const guest = { guest: true, admin: false, canShare: false }
    for (const sub of ['', 'about', 'users', 'shares', 'settings/site']) {
      expect(manageRedirect(sub, guest), sub).toBe('/@login')
    }
  })

  it('enforces non-admin and share permission boundaries', () => {
    const basic = { guest: false, admin: false, canShare: false }
    expect(manageRedirect('', basic)).toBeNull()
    expect(manageRedirect('about', basic)).toBeNull()
    expect(manageRedirect('shares', basic)).toBe('/@manage')
    for (const sub of ['users', 'storages', 'storages/new', 'storages/1', 'metas', 'settings/site', 'indexes', 'backup']) {
      expect(manageRedirect(sub, basic), sub).toBe('/@manage')
    }

    const sharer = { guest: false, admin: false, canShare: true }
    expect(manageRedirect('shares', sharer)).toBeNull()
    expect(manageRedirect('users', sharer)).toBe('/@manage')

    // Admin without Share permission bit can still open shares to view all users' shares
    const adminNoShare = { guest: false, admin: true, canShare: false }
    expect(manageRedirect('shares', adminNoShare)).toBeNull()
  })

  it('allows all admin routes and handles special redirects and invalid sub-paths', () => {
    const admin = { guest: false, admin: true, canShare: true }
    const allowed = [
      '',
      'shares',
      'storages',
      'storages/new',
      'storages/42',
      'users',
      'metas',
      'indexes',
      'backup',
      'about',
      ...SETTING_GROUPS.map((g) => `settings/${g}`),
    ]
    for (const sub of allowed) {
      expect(manageRedirect(sub, admin), sub).toBeNull()
    }

    // Special redirects for admin
    expect(manageRedirect('settings', admin)).toBe('/@manage/settings/site')
    expect(manageRedirect('settings/offline_download', admin)).toBe('/@transfer/downloaders')
    expect(manageRedirect('settings/index', admin)).toBe('/@manage/indexes')

    // Non-admin special redirects all fall back to /@manage
    const basic = { guest: false, admin: false, canShare: false }
    expect(manageRedirect('settings', basic)).toBe('/@manage')
    expect(manageRedirect('settings/offline_download', basic)).toBe('/@manage')
    expect(manageRedirect('settings/index', basic)).toBe('/@manage')

    // Invalid or unsupported sub-paths
    for (const sub of ['storages/0', 'storages/abc', 'settings/media', 'settings/transcode', 'bogus']) {
      expect(manageRedirect(sub, admin), sub).toBe('/@manage')
    }
  })
})
