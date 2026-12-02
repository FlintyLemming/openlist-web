import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '~/api/types'
import { Perm } from '~/state/session'

const who = vi.hoisted(() => ({
  me: { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false } as User | null,
}))

vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => who.me,
  isGuest: () => who.me?.role === 1,
  isAdmin: () => who.me?.role === 2,
  permBit: (p: number) => !!who.me && (((who.me.permission >> p) & 1) === 1),
}))

import { setLocale } from '~/i18n'
import { setDirtyGuard } from '~/pages/manage/context'
import { ensureManageDict } from '~/pages/manage/i18n'
import ManagePage from '~/pages/manage/ManagePage'
import { initRouter, loc } from '~/state/router'
import { initViewport } from '~/state/viewport'
import { useNarrow } from '../../viewport'

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureManageDict('zh-CN')
})

beforeEach(() => {
  who.me = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false }
  setDirtyGuard(null)
  initViewport(undefined)
  history.replaceState(null, '', '/@manage')
  initRouter('/')
})

afterEach(() => {
  cleanup()
  setDirtyGuard(null)
  initViewport(undefined)
  history.replaceState(null, '', '/')
  initRouter('/')
})

describe('ManagePage shell & navigation', () => {
  it('shows minimal sidebar for non-admins and full ordered sidebar for admins on wide screens', () => {
    who.me = { id: 3, username: 'u', base_path: '/', role: 0, permission: 0, disabled: false }
    const r1 = render(() => <ManagePage sub="" />)
    expect([...r1.container.querySelectorAll('.mg-side a.ti')].map((el) => el.textContent?.trim())).toEqual([
      '个人资料',
      '关于',
    ])
    expect(r1.container.querySelector('.mg-sep')).toBeNull()
    r1.unmount()

    who.me = { id: 3, username: 'u', base_path: '/', role: 0, permission: 1 << Perm.Share, disabled: false }
    const r2 = render(() => <ManagePage sub="" />)
    expect([...r2.container.querySelectorAll('.mg-side a.ti')].map((el) => el.textContent?.trim())).toEqual([
      '个人资料',
      '我的分享',
      '关于',
    ])
    expect(r2.container.querySelector('.mg-sep')).toBeNull()
    r2.unmount()

    who.me = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false }
    const r3 = render(() => <ManagePage sub="" />)
    expect([...r3.container.querySelectorAll('.mg-side a.ti')].map((el) => el.textContent?.trim())).toEqual([
      '个人资料',
      '我的分享',
      '存储',
      '用户',
      '元信息',
      '站点',
      '样式',
      '预览',
      '全局',
      '单点登录',
      'LDAP',
      'S3',
      'FTP / SFTP',
      '流量与并发',
      '搜索索引',
      '备份与恢复',
      '关于',
    ])
    expect(r3.container.querySelector('.mg-sep')).not.toBeNull()
  })

  it('uses .mg-wide for table routes and .mg-form for form routes', () => {
    for (const sub of ['shares', 'storages', 'users', 'metas']) {
      const r = render(() => <ManagePage sub={sub} />)
      expect(r.container.querySelector('.mg-wide'), sub).not.toBeNull()
      expect(r.container.querySelector('.mg-form'), sub).toBeNull()
      r.unmount()
    }
    for (const sub of ['', 'storages/new', 'storages/3', 'settings/site', 'indexes', 'backup', 'about']) {
      const r = render(() => <ManagePage sub={sub} />)
      expect(r.container.querySelector('.mg-form'), sub).not.toBeNull()
      expect(r.container.querySelector('.mg-wide'), sub).toBeNull()
      r.unmount()
    }
  })

  it('respects setDirtyGuard before navigating from the sidebar', async () => {
    render(() => <ManagePage sub="" />)
    const aboutLink = screen.getByRole('link', { name: '关于' })

    setDirtyGuard(() => false)
    fireEvent.click(aboutLink)
    await Promise.resolve()
    await Promise.resolve()
    expect(loc().path).toBe('/@manage')

    setDirtyGuard(() => true)
    fireEvent.click(aboutLink)
    await waitFor(() => expect(loc().path).toBe('/@manage/about'))
  })

  it('replaces .mg-side with a top combobox on narrow screens', async () => {
    useNarrow(true)
    const { container } = render(() => <ManagePage sub="" />)
    expect(container.querySelector('.mg-side')).toBeNull()

    const select = screen.getByRole('combobox', { name: '管理导航' }) as HTMLSelectElement
    expect([...select.options].map((o) => o.text)).toContain('设置 · 站点')

    fireEvent.change(select, { target: { value: '/@manage/users' } })
    await waitFor(() => expect(loc().path).toBe('/@manage/users'))
  })
})
