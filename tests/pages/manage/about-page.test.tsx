import { cleanup, render, screen } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '~/api/types'

const [mockSettings, setMockSettings] = createSignal<Record<string, string>>({ version: 'v4.2.10' })
const [mockMe, setMockMe] = createSignal<User | null>({
  id: 3,
  username: 'tester',
  base_path: '/',
  role: 0,
  permission: 0,
  disabled: false,
})

vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => mockMe(),
  isAdmin: () => mockMe()?.role === 2,
  isGuest: () => mockMe()?.role === 1,
  setting: (key: string) => mockSettings()[key] ?? '',
}))

import { setLocale } from '~/i18n'
import AboutPage from '~/pages/manage/about/AboutPage'
import { ensureManageDict } from '~/pages/manage/i18n'

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureManageDict('zh-CN')
})

beforeEach(() => {
  setMockSettings({ version: 'v4.2.10' })
  setMockMe({ id: 3, username: 'tester', base_path: '/', role: 0, permission: 0, disabled: false })
})

afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  await setLocale('zh-CN')
})

describe('AboutPage', () => {
  it('displays frontend __APP_VERSION__, backend setting("version"), links with noopener noreferrer, MIT notice, and makes zero network requests for non-admin users', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    render(() => <AboutPage />)

    expect(screen.getByRole('heading', { name: '关于' })).toBeTruthy()
    expect(screen.getByText(__APP_VERSION__)).toBeTruthy()
    expect(screen.getByText('v4.2.10')).toBeTruthy()
    expect(screen.getByText(/MIT/)).toBeTruthy()

    const links = screen.getAllByRole('link') as HTMLAnchorElement[]
    expect(links.length).toBeGreaterThanOrEqual(2)
    expect(links.some((a) => a.href.includes('github.com/OpenListTeam/OpenList'))).toBe(true)
    expect(links.some((a) => a.href.includes('doc.oplist.org'))).toBe(true)
    for (const a of links) {
      expect(a.target).toBe('_blank')
      expect(a.rel).toContain('noopener')
      expect(a.rel).toContain('noreferrer')
    }

    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('handles missing backend version gracefully and renders in English', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    setMockSettings({})
    await ensureManageDict('en')
    await setLocale('en')

    render(() => <AboutPage />)

    expect(screen.getByRole('heading', { name: 'About' })).toBeTruthy()
    expect(screen.getByText(__APP_VERSION__)).toBeTruthy()
    expect(screen.getByText('Unknown')).toBeTruthy()
    expect(screen.getByText(/MIT License/)).toBeTruthy()
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
