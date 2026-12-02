import { Show } from 'solid-js'
import { locale, setLocale, t, type Locale } from '~/i18n'
import { LocaleToggle } from '~/i18n/LocaleToggle'
import { loc, navigate, navigateGuarded, refOf } from '~/state/router'
import { signOut } from './bootstate'
import { isAdmin, isGuest, me, Perm, permBit } from '~/state/session'
import { setThemeMode, themeMode, type ThemeMode } from '~/state/theme'
import { uploadQueue } from '~/state/uploads'
import { narrow } from '~/state/viewport'
import { Button, IconButton } from '~/ui/Button'
import { confirmDialog } from '~/ui/Dialog'
import { Icon } from '~/ui/Icon'
import { openMenuFrom, openSheet, type MenuItem } from '~/ui/Menu'

const LOCALES: { id: Locale; label: string }[] = [
  { id: 'zh-CN', label: '中文' },
  { id: 'en', label: 'English' },
]
const THEMES: { id: ThemeMode; key: 'theme.system' | 'theme.light' | 'theme.dark' }[] = [
  { id: 'system', key: 'theme.system' },
  { id: 'light', key: 'theme.light' },
  { id: 'dark', key: 'theme.dark' },
]

function buildItems(): MenuItem[] {
  const top: MenuItem[] = [
    { id: 'profile', label: t('user.profile'), icon: 'user', onSelect: () => void navigateGuarded('/@manage') },
  ]
  if (isAdmin() || permBit(Perm.Share)) {
    top.push({ id: 'shares', label: t('user.shares'), icon: 'share', onSelect: () => void navigateGuarded('/@manage/shares') })
  }
  return [
    ...top,
    { separator: true },
    ...LOCALES.map<MenuItem>((l) => ({
      id: 'lang-' + l.id,
      label: `${t('user.language')} · ${l.label}`,
      checked: locale() === l.id,
      radio: true,
      onSelect: () => void setLocale(l.id),
    })),
    { separator: true },
    ...THEMES.map<MenuItem>((m) => ({
      id: 'theme-' + m.id,
      label: `${t('user.theme')} · ${t(m.key)}`,
      checked: themeMode() === m.id,
      radio: true,
      onSelect: () => setThemeMode(m.id),
    })),
    { separator: true },
    {
      id: 'logout',
      label: t('user.logout'),
      icon: 'logout',
      onSelect: () => void leave(),
    },
  ]
}

/** Signing out cancels the uploads still going (they must never run for the next account): ask first. */
async function leave(): Promise<void> {
  const n = uploadQueue.activeCount()
  if (n > 0 && !(await confirmDialog({ title: t('user.logout'), message: t('upload.logout_msg', { n }), okText: t('user.logout'), danger: true }))) return
  uploadQueue.reset()
  await signOut()
  navigate('/@login')
}

// Reads the resolved theme off <html> so 'system' mode flips to the opposite of what is shown.
const isDark = (): boolean => themeMode() !== 'light' && (themeMode() === 'dark' || document.documentElement.dataset.theme === 'dark')
const toggleTheme = (): void => setThemeMode(isDark() ? 'light' : 'dark')

export function UserMenu() {
  const openUser = (e: MouseEvent) => {
    const items = buildItems()
    const trigger = e.currentTarget as HTMLElement
    if (narrow()) openSheet(items, trigger.getAttribute('aria-label') ?? undefined, trigger)
    else openMenuFrom(e, items)
  }
  return (
    <>
      <IconButton variant="ghost" class="topbar-theme" icon={isDark() ? 'sun' : 'moon'} label={t('theme.toggle')} onClick={toggleTheme} />
      <Show
        when={!isGuest() && me()}
        fallback={
          <>
            <LocaleToggle />
            <Button
              variant="primary"
              onClick={() => navigate('/@login', { query: { redirect: refOf(loc()) } })}
            >
              {t('user.login')}
            </Button>
          </>
        }
      >
        {(u) => (
          <button type="button" class="topbar-user" aria-label={t('user.menu_of', { name: u().username })} aria-haspopup="menu" onClick={openUser}>
            <span class="topbar-avatar" aria-hidden="true">
              {u().username.slice(0, 1).toUpperCase()}
            </span>
            <span class="topbar-uname">{u().username}</span>
            <Icon name="chevron-down" size={12} />
          </button>
        )}
      </Show>
    </>
  )
}
