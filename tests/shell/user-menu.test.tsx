import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '~/api/types'
import { Perm } from '~/state/session'

const who = vi.hoisted(() => ({
  me: { id: 3, username: 'tester', base_path: '/', role: 0, permission: 0, disabled: false } as User | null,
}))

vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => who.me,
  isGuest: () => who.me?.role === 1,
  isAdmin: () => who.me?.role === 2,
  permBit: (p: number) => !!who.me && (((who.me.permission >> p) & 1) === 1),
}))

import { locale, setLocale } from '~/i18n'
import { setDirtyGuard } from '~/pages/manage/context'
import { UserMenu } from '~/shell/UserMenu'
import { initRouter, loc } from '~/state/router'
import { initViewport } from '~/state/viewport'
import { closeMenu } from '~/ui/Menu'
import { useNarrow } from '../viewport'

beforeEach(async () => {
  await setLocale('zh-CN')
  setDirtyGuard(null)
  who.me = { id: 3, username: 'tester', base_path: '/', role: 0, permission: 0, disabled: false }
  history.replaceState(null, '', '/')
  initRouter('/')
})

afterEach(() => {
  closeMenu()
  cleanup()
  initViewport(undefined)
  setDirtyGuard(null)
  history.replaceState(null, '', '/')
  initRouter('/')
})

describe('UserMenu links', () => {
  it('shows profile without shares for a non-guest lacking the share bit', async () => {
    render(() => <UserMenu />)
    fireEvent.click(document.querySelector('.topbar-user')!)

    const profile = await screen.findByRole('menuitem', { name: '个人资料' })
    expect(screen.queryByRole('menuitem', { name: '我的分享' })).toBeNull()

    fireEvent.click(profile)
    expect(loc().path).toBe('/@manage')
  })

  it('shows profile and shares for a non-guest with the share bit', async () => {
    who.me = { id: 3, username: 'tester', base_path: '/', role: 0, permission: 1 << Perm.Share, disabled: false }
    render(() => <UserMenu />)
    fireEvent.click(document.querySelector('.topbar-user')!)

    expect(await screen.findByRole('menuitem', { name: '个人资料' })).toBeTruthy()
    const shares = screen.getByRole('menuitem', { name: '我的分享' })
    fireEvent.click(shares)
    expect(loc().path).toBe('/@manage/shares')
  })

  it('shows profile and shares for an admin even without the share bit', async () => {
    who.me = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }
    render(() => <UserMenu />)
    fireEvent.click(document.querySelector('.topbar-user')!)

    expect(await screen.findByRole('menuitem', { name: '个人资料' })).toBeTruthy()
    const shares = screen.getByRole('menuitem', { name: '我的分享' })
    fireEvent.click(shares)
    expect(loc().path).toBe('/@manage/shares')
  })

  it('shows the login button and language switcher for a guest', async () => {
    who.me = { id: 2, username: 'guest', base_path: '/', role: 1, permission: 0, disabled: false }
    render(() => <UserMenu />)
    expect(document.querySelector('.topbar-user')).toBeNull()
    expect(screen.getByRole('button', { name: '登录' })).toBeTruthy()
    const toggle = screen.getByRole('button', { name: '切换语言' })
    expect(toggle.textContent).toBe('EN')
    fireEvent.click(toggle)
    await waitFor(() => expect(locale()).toBe('en'))
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy()
  })

  it('hides the standalone language button when signed in (language stays in user menu)', () => {
    render(() => <UserMenu />)
    expect(document.querySelector('.topbar-lang')).toBeNull()
  })

  it('opens a bottom sheet on narrow viewports', async () => {
    useNarrow()
    render(() => <UserMenu />)
    fireEvent.click(document.querySelector('.topbar-user')!)
    const menu = await screen.findByRole('menu')
    expect(menu.classList.contains('sheet')).toBe(true)
    expect(document.querySelector('.sheet-scrim')).not.toBeNull()
  })

  it('respects setDirtyGuard before navigating via Profile and My Shares menu items', async () => {
    who.me = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }
    history.replaceState(null, '', '/@manage/settings/site')
    initRouter('/')
    render(() => <UserMenu />)

    setDirtyGuard(async () => false)
    fireEvent.click(document.querySelector('.topbar-user')!)
    fireEvent.click(await screen.findByRole('menuitem', { name: '个人资料' }))
    await Promise.resolve()
    await Promise.resolve()
    expect(loc().path).toBe('/@manage/settings/site')

    fireEvent.click(document.querySelector('.topbar-user')!)
    fireEvent.click(await screen.findByRole('menuitem', { name: '我的分享' }))
    await Promise.resolve()
    await Promise.resolve()
    expect(loc().path).toBe('/@manage/settings/site')

    setDirtyGuard(async () => true)
    fireEvent.click(document.querySelector('.topbar-user')!)
    fireEvent.click(await screen.findByRole('menuitem', { name: '我的分享' }))
    await waitFor(() => expect(loc().path).toBe('/@manage/shares'))

    fireEvent.click(document.querySelector('.topbar-user')!)
    fireEvent.click(await screen.findByRole('menuitem', { name: '个人资料' }))
    await waitFor(() => expect(loc().path).toBe('/@manage'))
  })
})
