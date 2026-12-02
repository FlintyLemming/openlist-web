import type { SettingItem, settingList, settingSave } from '~/api/admin'
import type { Resp } from '~/api/http'
import { normalizeMeta, type Meta, type metaCreate, type metaList, type metaUpdate } from '~/api/meta'
import type { Share, shareCreate, shareList, shareUpdate } from '~/api/share'
import type { Storage, storageCreate, storageList, storageUpdate } from '~/api/storage'
import type { User } from '~/api/types'
import type { UserSave, userCreate, userList, userUpdate } from '~/api/user'
import { decryptBackupValue, encryptBackupValue, verifyBackupSentinel } from './backup-crypto'

export type BackupSection = 'settings' | 'users' | 'storages' | 'metas' | 'shares'

export const BACKUP_SECTIONS: readonly BackupSection[] = ['settings', 'users', 'storages', 'metas', 'shares'] as const

export interface BackupApi {
  settingList: typeof settingList
  settingSave: typeof settingSave
  userList: typeof userList
  userCreate: typeof userCreate
  userUpdate: typeof userUpdate
  storageList: typeof storageList
  storageCreate: typeof storageCreate
  storageUpdate: typeof storageUpdate
  metaList: typeof metaList
  metaCreate: typeof metaCreate
  metaUpdate: typeof metaUpdate
  shareList: typeof shareList
  shareCreate: typeof shareCreate
  shareUpdate: typeof shareUpdate
}

export interface OpenListBackup {
  encrypted: string
  settings: SettingItem[]
  users: User[]
  storages: Storage[]
  metas: Meta[]
  shares: Share[]
}

export type RestoreErrorCode = 'load_section_failed'

export class BackupExportError extends Error {
  readonly section: BackupSection
  readonly serverMessage: string
  constructor(section: BackupSection, serverMessage = '') {
    super(serverMessage || section)
    this.name = 'BackupExportError'
    this.section = section
    this.serverMessage = serverMessage
  }
}

export interface RestoreEntry {
  section: BackupSection
  label: string
  ok: boolean
  skipped?: boolean
  message?: string
  errorCode?: RestoreErrorCode
}

export type ParseBackupResult =
  | { ok: true; data: OpenListBackup; encrypted: boolean }
  | { ok: false; reason: 'invalid_json' | 'need_password' | 'wrong_password' }

const SKIP_SETTING_KEYS = new Set(['version', 'index_progress'])

function encryptObjects<T extends object>(items: readonly T[], password: string): T[] {
  return items.map((item) => {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(item)) {
      if (v !== undefined) out[k] = password ? encryptBackupValue(v, password) : v
    }
    return out as unknown as T
  })
}

function decryptObjects<T>(raw: unknown[], password: string, encrypted: boolean): T[] | 'invalid' | 'wrong_password' {
  const out: T[] = []
  for (const item of raw) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return 'invalid'
    if (!encrypted) {
      out.push({ ...(item as Record<string, unknown>) } as unknown as T)
      continue
    }
    const decObj: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(item)) {
      if (typeof v !== 'string') return 'invalid'
      try {
        decObj[k] = decryptBackupValue(v, password)
      } catch {
        return 'wrong_password'
      }
    }
    out.push(decObj as unknown as T)
  }
  return out
}

async function fetchPaged<T>(
  name: BackupSection,
  fn: () => Promise<Resp<{ content: T[]; total: number } | null>>,
): Promise<T[]> {
  const r = await fn()
  if (r.code !== 200) throw new BackupExportError(name, r.message)
  return r.data?.content ?? []
}

export async function exportBackup(o: {
  sections: readonly BackupSection[]
  password: string
  api: BackupApi
}): Promise<OpenListBackup> {
  const wanted = new Set(o.sections)
  const out: OpenListBackup = {
    encrypted: o.password ? encryptBackupValue('encrypted', o.password) : '',
    settings: [],
    users: [],
    storages: [],
    metas: [],
    shares: [],
  }
  if (wanted.has('settings')) {
    const r = await o.api.settingList()
    if (r.code !== 200) throw new BackupExportError('settings', r.message)
    out.settings = encryptObjects(r.data ?? [], o.password)
  }
  if (wanted.has('users')) out.users = encryptObjects(await fetchPaged('users', o.api.userList), o.password)
  if (wanted.has('storages')) out.storages = encryptObjects(await fetchPaged('storages', o.api.storageList), o.password)
  if (wanted.has('metas')) out.metas = encryptObjects(await fetchPaged('metas', o.api.metaList), o.password)
  if (wanted.has('shares')) out.shares = encryptObjects(await fetchPaged('shares', o.api.shareList), o.password)
  return out
}

export function parseBackupFile(text: string, password: string): ParseBackupResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, reason: 'invalid_json' }
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return { ok: false, reason: 'invalid_json' }
  const obj = parsed as Record<string, unknown>
  if (obj.encrypted !== undefined && typeof obj.encrypted !== 'string') return { ok: false, reason: 'invalid_json' }
  if (obj.encrypted === undefined && !BACKUP_SECTIONS.some((s) => obj[s] !== undefined)) {
    return { ok: false, reason: 'invalid_json' }
  }
  for (const s of BACKUP_SECTIONS) {
    if (obj[s] !== undefined && !Array.isArray(obj[s])) return { ok: false, reason: 'invalid_json' }
  }

  const encField = typeof obj.encrypted === 'string' ? obj.encrypted : ''
  const encrypted = encField.length > 0
  if (encrypted) {
    if (!password) return { ok: false, reason: 'need_password' }
    if (!verifyBackupSentinel(encField, password)) return { ok: false, reason: 'wrong_password' }
  }

  const settings = decryptObjects<SettingItem>((obj.settings as unknown[]) ?? [], password, encrypted)
  const users = decryptObjects<User>((obj.users as unknown[]) ?? [], password, encrypted)
  const storages = decryptObjects<Storage>((obj.storages as unknown[]) ?? [], password, encrypted)
  const metas = decryptObjects<Meta>((obj.metas as unknown[]) ?? [], password, encrypted)
  const shares = decryptObjects<Share>((obj.shares as unknown[]) ?? [], password, encrypted)
  for (const res of [settings, users, storages, metas, shares]) {
    if (res === 'invalid') return { ok: false, reason: 'invalid_json' }
    if (res === 'wrong_password') return { ok: false, reason: 'wrong_password' }
  }
  return {
    ok: true,
    encrypted,
    data: {
      encrypted: encField,
      settings: settings as SettingItem[],
      users: users as User[],
      storages: storages as Storage[],
      metas: metas as Meta[],
      shares: shares as Share[],
    },
  }
}

const normalizeUser = (u: User, id: number): UserSave => ({
  id, username: u.username, password: '', base_path: u.base_path, role: u.role,
  permission: u.permission, disabled: u.disabled, sso_id: u.sso_id ?? '', allow_ldap: u.allow_ldap ?? true,
})

const stripStorage = (s: Storage, id: number): Storage => {
  const { mount_details: _, ...rest } = s
  return { ...rest, id }
}

const stripShare = (sh: Share): Omit<Share, 'creator_role'> => {
  const { creator_role: _, ...rest } = sh
  return rest
}

async function execEntry(section: BackupSection, label: string, fn: () => Promise<Resp<unknown>>): Promise<RestoreEntry> {
  try {
    const r = await fn()
    return r.code === 200 ? { section, label, ok: true } : { section, label, ok: false, message: r.message }
  } catch (e) {
    return { section, label, ok: false, message: e instanceof Error ? e.message : String(e) }
  }
}

async function restoreList<T>(o: {
  section: BackupSection
  items: readonly T[]
  override: boolean
  list: () => Promise<Resp<{ content: T[]; total: number } | null>>
  labelOf: (item: T) => string
  matchOf: (item: T, existing: readonly T[]) => T | undefined
  skip?: (item: T, match: T | undefined) => boolean
  write: (item: T, match: T | undefined) => Promise<Resp<unknown>>
  entries: RestoreEntry[]
}): Promise<void> {
  if (o.items.length === 0) return
  let existing: T[] = []
  if (o.override) {
    const r = await o.list()
    if (r.code !== 200 || !r.data) {
      o.entries.push({
        section: o.section,
        label: '',
        ok: false,
        ...(r.message ? { message: r.message } : { errorCode: 'load_section_failed' as const }),
      })
      return
    }
    existing = r.data.content ?? []
  }
  for (const item of o.items) {
    const label = o.labelOf(item)
    const match = o.override ? o.matchOf(item, existing) : undefined
    if (o.override && o.skip?.(item, match)) {
      o.entries.push({ section: o.section, label, ok: true, skipped: true })
      continue
    }
    o.entries.push(await execEntry(o.section, label, () => o.write(item, match)))
  }
}

export async function restoreBackup(o: {
  data: OpenListBackup
  sections: readonly BackupSection[]
  override: boolean
  currentUserId: number
  currentUsername: string
  onBeforeOverride?: () => Promise<void>
  api: BackupApi
}): Promise<RestoreEntry[]> {
  const wanted = new Set(o.sections)
  const entries: RestoreEntry[] = []
  if (o.override && o.onBeforeOverride) await o.onBeforeOverride()

  if (wanted.has('settings')) {
    const filtered = (o.data.settings ?? []).filter((s) => !SKIP_SETTING_KEYS.has(s.key))
    if (filtered.length > 0) entries.push(await execEntry('settings', '', () => o.api.settingSave(filtered)))
  }
  if (wanted.has('users')) {
    await restoreList({
      section: 'users', items: o.data.users, override: o.override, list: o.api.userList, entries,
      labelOf: (u) => u.username,
      matchOf: (u, list) => list.find((e) => e.username === u.username),
      skip: (u, match) => u.username === o.currentUsername || (match !== undefined && match.id === o.currentUserId),
      write: (u, match) => (match ? o.api.userUpdate(normalizeUser(u, match.id)) : o.api.userCreate(normalizeUser(u, 0))),
    })
  }
  if (wanted.has('storages')) {
    await restoreList({
      section: 'storages', items: o.data.storages, override: o.override, list: o.api.storageList, entries,
      labelOf: (s) => s.mount_path,
      matchOf: (s, list) => list.find((e) => e.mount_path === s.mount_path),
      write: (s, match) => (match ? o.api.storageUpdate(stripStorage(s, match.id)) : o.api.storageCreate(stripStorage(s, 0))),
    })
  }
  if (wanted.has('metas')) {
    await restoreList({
      section: 'metas', items: o.data.metas, override: o.override, list: o.api.metaList, entries,
      labelOf: (m) => m.path,
      matchOf: (m, list) => list.find((e) => e.path === m.path),
      write: (m, match) =>
        match ? o.api.metaUpdate(normalizeMeta({ ...m, id: match.id })) : o.api.metaCreate(normalizeMeta({ ...m, id: 0 })),
    })
  }
  if (wanted.has('shares')) {
    await restoreList({
      section: 'shares', items: o.data.shares, override: o.override, list: o.api.shareList, entries,
      labelOf: (sh) => sh.id,
      matchOf: (sh, list) => list.find((e) => e.id === sh.id),
      write: (sh, match) => (match ? o.api.shareUpdate(stripShare(sh)) : o.api.shareCreate(stripShare(sh))),
    })
  }
  return entries
}
