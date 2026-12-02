import { t } from '~/i18n'
import type { TopBarItem } from './TopBar'

export const TRANSFER_SUBS: readonly string[] = [
  '',
  'all',
  'offline',
  'upload',
  'copy',
  'decompress',
  'downloaders',
]

export const SETTING_GROUPS = [
  'site',
  'style',
  'preview',
  'global',
  'sso',
  'ldap',
  's3',
  'ftp',
  'traffic',
] as const

export type SettingGroupSlug = (typeof SETTING_GROUPS)[number]

export const MANAGE_SUBS: readonly string[] = [
  '',
  'shares',
  'storages',
  'storages/new',
  'users',
  'metas',
  ...SETTING_GROUPS.map((g) => `settings/${g}`),
  'indexes',
  'backup',
  'about',
]

export type ManageRoute =
  | { page: 'profile' | 'shares' | 'storages' | 'storage-new' | 'users' | 'metas' | 'indexes' | 'backup' | 'about' }
  | { page: 'storage-edit'; id: number }
  | { page: 'settings'; group: SettingGroupSlug }

const STATIC_MANAGE: Record<string, ManageRoute> = {
  '': { page: 'profile' },
  shares: { page: 'shares' },
  storages: { page: 'storages' },
  'storages/new': { page: 'storage-new' },
  users: { page: 'users' },
  metas: { page: 'metas' },
  indexes: { page: 'indexes' },
  backup: { page: 'backup' },
  about: { page: 'about' },
}

const SETTING_GROUP_SET: ReadonlySet<string> = new Set(SETTING_GROUPS)
const STORAGE_ID_RE = /^storages\/([1-9]\d*)$/

export function parseManageSub(sub: string): ManageRoute | null {
  if (Object.prototype.hasOwnProperty.call(STATIC_MANAGE, sub)) return STATIC_MANAGE[sub]!
  const m = STORAGE_ID_RE.exec(sub)
  if (m) {
    const id = Number(m[1])
    return Number.isSafeInteger(id) ? { page: 'storage-edit', id } : null
  }
  if (sub.startsWith('settings/')) {
    const group = sub.slice('settings/'.length)
    if (SETTING_GROUP_SET.has(group)) return { page: 'settings', group: group as SettingGroupSlug }
  }
  return null
}

export function navItems(o: { guest: boolean; admin: boolean; badge: number }): TopBarItem[] {
  const items: TopBarItem[] = [{ id: 'files', label: t('nav.files'), href: '/', icon: 'folder' }]
  if (!o.guest) {
    items.push({ id: 'transfer', label: t('nav.transfer'), href: '/@transfer', icon: 'transfer', badge: o.badge })
    if (o.admin) {
      items.push({ id: 'manage', label: t('nav.manage'), href: '/@manage', icon: 'gear' })
    }
  }
  return items
}

export function transferRedirect(sub: string, who: { guest: boolean; admin: boolean }): '/@login' | '/@transfer' | null {
  if (who.guest) return '/@login'
  if (sub === 'downloaders' && !who.admin) return '/@transfer'
  if (!TRANSFER_SUBS.includes(sub)) return '/@transfer'
  return null
}

export function manageRedirect(
  sub: string,
  who: { guest: boolean; admin: boolean; canShare: boolean },
): '/@login' | '/@manage' | '/@manage/settings/site' | '/@transfer/downloaders' | '/@manage/indexes' | null {
  if (who.guest) return '/@login'
  if (sub === 'settings') return who.admin ? '/@manage/settings/site' : '/@manage'
  if (sub === 'settings/offline_download') return who.admin ? '/@transfer/downloaders' : '/@manage'
  if (sub === 'settings/index') return who.admin ? '/@manage/indexes' : '/@manage'
  const r = parseManageSub(sub)
  if (!r) return '/@manage'
  if (r.page === 'profile' || r.page === 'about') return null
  if (r.page === 'shares') return who.admin || who.canShare ? null : '/@manage'
  return who.admin ? null : '/@manage'
}
