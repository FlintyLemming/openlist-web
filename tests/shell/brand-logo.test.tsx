import { cleanup, fireEvent, render } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ logo: '', site_title: 'OpenList' }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => null,
  isGuest: () => true,
  setting: (k: string) => (k === 'logo' ? state.logo : k === 'site_title' ? state.site_title : ''),
}))

import { AuthCard } from '~/pages/login/AuthCard'
import { ShareTopBar } from '~/pages/share/ShareTopBar'
import { BrandLogo, pickCustomLogo } from '~/shell/BrandLogo'
import { TopBar } from '~/shell/TopBar'
import { setThemeMode } from '~/state/theme'

afterEach(() => {
  cleanup()
  state.logo = ''
  state.site_title = 'OpenList'
  setThemeMode('light')
})

describe('pickCustomLogo', () => {
  it('returns empty string when unset or pointing at default OpenList logos', () => {
    expect(pickCustomLogo('', false)).toBe('')
    expect(pickCustomLogo('   \n  ', true)).toBe('')
    expect(pickCustomLogo('https://res.oplist.org/logo/logo.svg', false)).toBe('')
    expect(pickCustomLogo('https://res.oplist.org/logo/logo.png', true)).toBe('')
    expect(pickCustomLogo('https://cdn.jsdelivr.net/gh/OpenListTeam/Logo@main/logo.svg', false)).toBe('')
  })

  it('picks light and dark lines from multiline logo settings', () => {
    const raw = 'https://example.com/light.svg\nhttps://example.com/dark.svg'
    expect(pickCustomLogo(raw, false)).toBe('https://example.com/light.svg')
    expect(pickCustomLogo(raw, true)).toBe('https://example.com/dark.svg')
    expect(pickCustomLogo('https://example.com/only.png', true)).toBe('https://example.com/only.png')
  })

  it('accepts safe relative/data URLs and rejects unsafe schemes', () => {
    expect(pickCustomLogo('/custom/logo.svg', false)).toBe('/custom/logo.svg')
    expect(pickCustomLogo('./logo.png', false)).toBe('./logo.png')
    expect(pickCustomLogo('data:image/png;base64,AA==', false)).toBe('data:image/png;base64,AA==')
    expect(pickCustomLogo('javascript:alert(1)', false)).toBe('')
    expect(pickCustomLogo('//evil.example/logo.svg', false)).toBe('')
  })
})

describe('BrandLogo', () => {
  it('renders the inline official OpenList SVG by default', () => {
    const { container } = render(() => <BrandLogo />)
    const svg = container.querySelector('svg.brand-logo')
    expect(svg).not.toBeNull()
    expect(svg!.getAttribute('aria-hidden')).toBe('true')
    expect(svg!.querySelector('path.brand-logo-bar')).not.toBeNull()
    expect(svg!.querySelector('path.brand-logo-arc')).not.toBeNull()
    expect(container.querySelector('img')).toBeNull()
  })

  it('renders custom logo URLs per theme and falls back to inline SVG on image error', () => {
    state.logo = 'https://example.com/light.png\nhttps://example.com/dark.png'
    setThemeMode('light')
    const { container } = render(() => <BrandLogo />)

    const img = container.querySelector('img.brand-logo-img') as HTMLImageElement | null
    expect(img).not.toBeNull()
    expect(img!.getAttribute('src')).toBe('https://example.com/light.png')

    setThemeMode('dark')
    expect(container.querySelector('img.brand-logo-img')?.getAttribute('src')).toBe('https://example.com/dark.png')

    fireEvent.error(container.querySelector('img.brand-logo-img')!)
    expect(container.querySelector('img.brand-logo-img')).toBeNull()
    expect(container.querySelector('svg.brand-logo path.brand-logo-arc')).not.toBeNull()
  })

  it('replaces the placeholder letter O across TopBar, ShareTopBar, and AuthCard', () => {
    const { container } = render(() => (
      <>
        <TopBar items={[{ id: 'files', label: '文件', href: '/', icon: 'folder' }]} active="files" />
        <ShareTopBar title="共享文件夹" />
        <AuthCard title="登录" siteTitle="OpenList" />
      </>
    ))

    const svgs = container.querySelectorAll('svg.brand-logo')
    expect(svgs.length).toBe(3)
    expect(container.querySelectorAll('.topbar-logo b, .auth-brand b').length).toBe(0)
  })
})
