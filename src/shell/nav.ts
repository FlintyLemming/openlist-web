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

export function navItems(o: { guest: boolean; badge: number }): TopBarItem[] {
  const items: TopBarItem[] = [{ id: 'files', label: t('nav.files'), href: '/', icon: 'folder' }]
  if (!o.guest) {
    items.push({ id: 'transfer', label: t('nav.transfer'), href: '/@transfer', icon: 'transfer', badge: o.badge })
  }
  return items
}

export function transferRedirect(sub: string, who: { guest: boolean; admin: boolean }): '/@login' | '/@transfer' | null {
  if (who.guest) return '/@login'
  if (sub === 'downloaders' && !who.admin) return '/@transfer'
  if (!TRANSFER_SUBS.includes(sub)) return '/@transfer'
  return null
}
