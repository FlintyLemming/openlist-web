import { describe, expect, it, vi } from 'vitest'
import type { SettingItem } from '~/api/admin'
import type { Meta } from '~/api/meta'
import type { Share } from '~/api/share'
import type { Storage } from '~/api/storage'
import type { User } from '~/api/types'
import { BACKUP_SECTIONS, exportBackup, parseBackupFile, restoreBackup, type BackupApi, type OpenListBackup } from '~/lib/backup'
import { decryptBackupValue, verifyBackupSentinel } from '~/lib/backup-crypto'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const fail = (message: string, code = 500) => ({ code, message, data: null })

const mkSetting = (key: string, value = 'v'): SettingItem => ({
  key, value, help: '', type: 'string', options: '', group: 1, flag: 0, index: 0,
})
const mkUser = (over: Partial<User> = {}): User => ({
  id: 10, username: 'alice', base_path: '/a', role: 0, permission: 248, disabled: false, ...over,
})
const mkStorage = (over: Partial<Storage> = {}): Storage => ({
  id: 20, mount_path: '/local', order: 0, driver: 'Local', cache_expiration: 30, custom_cache_policies: '',
  status: 'work', addition: '{"root_folder_path":"/data"}', remark: '', modified: '2026-01-01T00:00:00Z',
  disabled: false, disable_index: false, enable_sign: false, seed_policy: 'inherit', order_by: '',
  order_direction: '', extract_folder: '', web_proxy: false, webdav_policy: '302_redirect',
  proxy_range: false, down_proxy_url: '', disable_proxy_sign: false,
  mount_details: { total_space: 100, used_space: 40, free_space: 60 }, ...over,
})
const mkMeta = (over: Partial<Meta> = {}): Meta => ({
  id: 30, path: '/local/sec', read_users: [1, 3], read_users_sub: true, write_users: [], write_users_sub: false,
  password: 'pw', p_sub: true, write: false, w_sub: false, hide: '', h_sub: false, readme: 'hi', r_sub: false,
  header: '', header_sub: false, ...over,
})
const mkShare = (over: Partial<Share> = {}): Share => ({
  id: 'sh-1', expires: null, pwd: '123', accessed: 2, max_accessed: 10, disabled: false, remark: 'demo',
  readme: '', header: '', order_by: '', order_direction: '', extract_folder: '', files: ['/local/a.txt'],
  creator: 'admin', creator_role: 2, ...over,
})

function makeApi(overrides: Partial<BackupApi> = {}): BackupApi {
  return {
    settingList: vi.fn().mockResolvedValue(ok([mkSetting('site_title', 'OpenList')])),
    settingSave: vi.fn().mockResolvedValue(ok(null)),
    userList: vi.fn().mockResolvedValue(ok({ content: [mkUser()], total: 1 })),
    userCreate: vi.fn().mockResolvedValue(ok(null)),
    userUpdate: vi.fn().mockResolvedValue(ok(null)),
    storageList: vi.fn().mockResolvedValue(ok({ content: [mkStorage()], total: 1 })),
    storageCreate: vi.fn().mockResolvedValue(ok({ id: 99 })),
    storageUpdate: vi.fn().mockResolvedValue(ok(null)),
    metaList: vi.fn().mockResolvedValue(ok({ content: [mkMeta()], total: 1 })),
    metaCreate: vi.fn().mockResolvedValue(ok(null)),
    metaUpdate: vi.fn().mockResolvedValue(ok(null)),
    shareList: vi.fn().mockResolvedValue(ok({ content: [mkShare()], total: 1 })),
    shareCreate: vi.fn().mockResolvedValue(ok(mkShare())),
    shareUpdate: vi.fn().mockResolvedValue(ok(mkShare())),
    ...overrides,
  }
}

describe('exportBackup', () => {
  it('fetches only checked sections and leaves unchecked empty with encrypted="" in plain mode', async () => {
    const api = makeApi()
    const out = await exportBackup({ sections: ['settings', 'metas'], password: '', api })
    expect(out.encrypted).toBe('')
    expect(out.settings).toHaveLength(1)
    expect(out.metas).toHaveLength(1)
    expect([out.users, out.storages, out.shares]).toEqual([[], [], []])
    expect(api.settingList).toHaveBeenCalledTimes(1)
    expect(api.metaList).toHaveBeenCalledTimes(1)
    expect(api.userList).not.toHaveBeenCalled()
    expect(api.storageList).not.toHaveBeenCalled()
    expect(api.shareList).not.toHaveBeenCalled()
  })

  it('encrypts sentinel and every own property of all 5 arrays when password is set', async () => {
    const api = makeApi()
    const out = await exportBackup({ sections: BACKUP_SECTIONS, password: 'pw-export', api })
    expect(verifyBackupSentinel(out.encrypted, 'pw-export')).toBe(true)
    for (const sec of BACKUP_SECTIONS) {
      expect(out[sec]).toHaveLength(1)
      const obj = out[sec][0] as unknown as Record<string, unknown>
      for (const [k, v] of Object.entries(obj)) {
        expect(typeof v, `${sec}.${k}`).toBe('string')
        expect(() => decryptBackupValue(v as string, 'pw-export'), `${sec}.${k}`).not.toThrow()
      }
    }
    expect(decryptBackupValue((out.users[0] as unknown as Record<string, string>).permission!, 'pw-export')).toBe(248)
    expect(decryptBackupValue((out.shares[0] as unknown as Record<string, string>).files!, 'pw-export')).toEqual(['/local/a.txt'])
  })
})

describe('parseBackupFile', () => {
  it('rejects invalid JSON / non-backup shapes and handles password & legacy missing sections', async () => {
    for (const bad of ['{bad', '[]', '{"foo":"bar"}', '{"encrypted":"","settings":"bad"}']) {
      expect(parseBackupFile(bad, '')).toEqual({ ok: false, reason: 'invalid_json' })
    }
    const encJson = JSON.stringify(await exportBackup({ sections: BACKUP_SECTIONS, password: 'right-pw', api: makeApi() }))
    expect(parseBackupFile(encJson, '')).toEqual({ ok: false, reason: 'need_password' })
    expect(parseBackupFile(encJson, 'wrong-pw')).toEqual({ ok: false, reason: 'wrong_password' })

    const parsed = parseBackupFile(encJson, 'right-pw')
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.encrypted).toBe(true)
      expect(parsed.data.settings[0]!.group).toBe(1)
      expect(parsed.data.users[0]!.permission).toBe(248)
      expect(parsed.data.storages[0]!.cache_expiration).toBe(30)
      expect(parsed.data.metas[0]!.read_users).toEqual([1, 3])
      expect(parsed.data.shares[0]!.expires).toBeNull()
      expect(parsed.data.shares[0]!.files).toEqual(['/local/a.txt'])
    }

    const legacy = parseBackupFile(JSON.stringify({ encrypted: '', settings: [mkSetting('site_title', 'Old')], users: [] }), '')
    expect(legacy.ok).toBe(true)
    if (legacy.ok) {
      expect(legacy.encrypted).toBe(false)
      expect(legacy.data.settings).toHaveLength(1)
      expect([legacy.data.storages, legacy.data.metas, legacy.data.shares]).toEqual([[], [], []])
    }
  })
})

describe('restoreBackup', () => {
  it('enforces strict order, filters settings, strips readonly fields, normalizes users/metas, and sets id=0 when override=false', async () => {
    const order: string[] = []
    const api = makeApi({
      settingSave: vi.fn(async () => (order.push('settings'), ok(null))),
      userCreate: vi.fn(async () => (order.push('users'), ok(null))),
      storageCreate: vi.fn(async () => (order.push('storages'), ok({ id: 1 }))),
      metaCreate: vi.fn(async () => (order.push('metas'), ok(null))),
      shareCreate: vi.fn(async () => (order.push('shares'), ok(mkShare()))),
    })
    const onBeforeOverride = vi.fn(async () => { order.push('snapshot') })
    const data: OpenListBackup = {
      encrypted: '',
      settings: [mkSetting('version', 'v4.2.10'), mkSetting('index_progress', '{}'), mkSetting('site_title', 'New')],
      users: [mkUser({ id: 77, username: 'bob', sso_id: undefined, allow_ldap: undefined })],
      storages: [mkStorage({ id: 88, mount_path: '/drive' })],
      metas: [{ ...mkMeta({ id: 99, path: '/drive/lock' }), read_users: null as unknown as number[], write_users: null as unknown as number[] }],
      shares: [mkShare({ id: 'keep-str-id', creator_role: 2 })],
    }
    const entries = await restoreBackup({
      data, sections: ['shares', 'metas', 'storages', 'users', 'settings'], override: false,
      currentUserId: 1, currentUsername: 'admin', onBeforeOverride, api,
    })

    expect(order).toEqual(['settings', 'users', 'storages', 'metas', 'shares'])
    expect(onBeforeOverride).not.toHaveBeenCalled()
    expect(entries.every((e) => e.ok && !e.skipped)).toBe(true)
    expect(api.settingSave).toHaveBeenCalledWith([mkSetting('site_title', 'New')])
    expect(api.userCreate).toHaveBeenCalledWith({
      id: 0, username: 'bob', password: '', base_path: '/a', role: 0, permission: 248, disabled: false, sso_id: '', allow_ldap: true,
    })
    const createdStorage = (api.storageCreate as ReturnType<typeof vi.fn>).mock.calls[0]![0] as Storage
    expect(createdStorage.id).toBe(0)
    expect('mount_details' in createdStorage).toBe(false)
    const createdMeta = (api.metaCreate as ReturnType<typeof vi.fn>).mock.calls[0]![0] as Meta
    expect(createdMeta.id).toBe(0)
    expect(createdMeta.read_users).toEqual([])
    expect(createdMeta.write_users).toEqual([])
    const createdShare = (api.shareCreate as ReturnType<typeof vi.fn>).mock.calls[0]![0] as Record<string, unknown>
    expect(createdShare.id).toBe('keep-str-id')
    expect('creator_role' in createdShare).toBe(false)
  })

  it('continues remaining items on per-item error in non-override mode', async () => {
    const api = makeApi({
      userCreate: vi.fn().mockResolvedValueOnce(fail('username exists', 400)).mockResolvedValueOnce(ok(null)),
    })
    const entries = await restoreBackup({
      data: { encrypted: '', settings: [], users: [mkUser({ username: 'dup' }), mkUser({ username: 'fresh' })], storages: [], metas: [], shares: [] },
      sections: ['users'], override: false, currentUserId: 1, currentUsername: 'admin', api,
    })
    expect(entries).toEqual([
      { section: 'users', label: 'dup', ok: false, message: 'username exists' },
      { section: 'users', label: 'fresh', ok: true },
    ])
  })

  it('in override mode invokes onBeforeOverride first, copies existing.id on match, creates unmatched, and skips current admin', async () => {
    const events: string[] = []
    const api = makeApi({
      settingSave: vi.fn(async () => (events.push('settingSave'), ok(null))),
      userList: vi.fn(async () => ok({ content: [mkUser({ id: 1, username: 'admin', role: 2 }), mkUser({ id: 5, username: 'alice' }), mkUser({ id: 9, username: 'renamed-self', role: 2 })], total: 3 })),
      userUpdate: vi.fn(async (u) => (events.push(`userUpdate:${u.username}:${u.id}`), ok(null))),
      userCreate: vi.fn(async (u) => (events.push(`userCreate:${u.username}:${u.id}`), ok(null))),
      storageList: vi.fn(async () => ok({ content: [mkStorage({ id: 42, mount_path: '/existing' })], total: 1 })),
      storageUpdate: vi.fn(async (s) => (events.push(`storageUpdate:${s.mount_path}:${s.id}`), ok(null))),
      storageCreate: vi.fn(async (s) => (events.push(`storageCreate:${s.mount_path}:${s.id}`), ok({ id: 43 }))),
      metaList: vi.fn(async () => ok({ content: [mkMeta({ id: 66, path: '/existing/m' })], total: 1 })),
      metaUpdate: vi.fn(async (m) => (events.push(`metaUpdate:${m.path}:${m.id}`), ok(null))),
      metaCreate: vi.fn(async (m) => (events.push(`metaCreate:${m.path}:${m.id}`), ok(null))),
      shareList: vi.fn(async () => ok({ content: [mkShare({ id: 'sh-old' })], total: 1 })),
      shareUpdate: vi.fn(async (sh) => (events.push(`shareUpdate:${sh.id}`), ok(mkShare({ id: sh.id })))),
      shareCreate: vi.fn(async (sh) => (events.push(`shareCreate:${sh.id}`), ok(mkShare({ id: sh.id ?? '' })))),
    })
    const onBeforeOverride = vi.fn(async () => { events.push('onBeforeOverride') })
    const data: OpenListBackup = {
      encrypted: '',
      settings: [mkSetting('site_title', 'Updated')],
      users: [mkUser({ id: 999, username: 'admin', role: 2 }), mkUser({ id: 123, username: 'alice', sso_id: 'sso-a', allow_ldap: false }), mkUser({ id: 456, username: 'charlie' })],
      storages: [mkStorage({ id: 100, mount_path: '/existing' }), mkStorage({ id: 101, mount_path: '/brand-new' })],
      metas: [mkMeta({ id: 200, path: '/existing/m' }), mkMeta({ id: 201, path: '/new/m' })],
      shares: [mkShare({ id: 'sh-old' }), mkShare({ id: 'sh-new' })],
    }

    const entries = await restoreBackup({
      data, sections: BACKUP_SECTIONS, override: true, currentUserId: 1, currentUsername: 'admin', onBeforeOverride, api,
    })
    expect(events).toEqual([
      'onBeforeOverride', 'settingSave', 'userUpdate:alice:5', 'userCreate:charlie:0',
      'storageUpdate:/existing:42', 'storageCreate:/brand-new:0', 'metaUpdate:/existing/m:66',
      'metaCreate:/new/m:0', 'shareUpdate:sh-old', 'shareCreate:sh-new',
    ])
    expect(api.userUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: 5, username: 'alice', password: '', sso_id: 'sso-a', allow_ldap: false }))
    expect(entries).toContainEqual({ section: 'users', label: 'admin', ok: true, skipped: true })

    // Also skips when matched existing user has currentUserId even if currentUsername differs
    const byId = await restoreBackup({
      data: { encrypted: '', settings: [], users: [mkUser({ id: 888, username: 'renamed-self', role: 2 })], storages: [], metas: [], shares: [] },
      sections: ['users'], override: true, currentUserId: 9, currentUsername: 'other-name', api,
    })
    expect(byId).toEqual([{ section: 'users', label: 'renamed-self', ok: true, skipped: true }])
  })
})
