import { cleanup, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'

const who = vi.hoisted(() => ({ guest: false }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => ({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }),
  isGuest: () => who.guest,
}))

import { TopBar } from '~/shell/TopBar'
import { UserMenu } from '~/shell/UserMenu'

afterEach(() => {
  cleanup()
  who.guest = false
})

const mount = () =>
  render(() => (
    <TopBar items={[{ id: 'files', label: '文件', href: '/', icon: 'folder', badge: 3 }]} active="files">
      <UserMenu />
    </TopBar>
  ))

describe('TopBar parts the phone layout reshapes (spec §15)', () => {
  it('each tab carries a nav icon; its text and badge stay (the phone hides the text visually only)', () => {
    mount()
    const tab = screen.getByRole('link', { name: /文件/ })
    expect(tab.querySelector('.topbar-ico svg')).not.toBeNull()
    expect(tab.querySelector('.topbar-tab-label')!.textContent).toBe('文件')
    expect(tab.querySelector('.badge')!.textContent).toBe('3')
    expect(tab.hasAttribute('title')).toBe(false) // no new desktop tooltip
  })

  it('marks the theme button and the user name, which the phone hides behind the avatar', () => {
    mount()
    expect(document.querySelector('.topbar-theme')?.getAttribute('aria-label')).toBe('切换主题')
    expect(document.querySelector('.topbar-user .topbar-uname')!.textContent).toBe('admin')
  })

  it('a guest has no user menu: the theme button stays next to 登录', () => {
    who.guest = true
    mount()
    expect(document.querySelector('.topbar-user')).toBeNull()
    expect(document.querySelector('.topbar-theme')).not.toBeNull()
    expect(screen.getByRole('button', { name: '登录' })).toBeTruthy()
  })
})
