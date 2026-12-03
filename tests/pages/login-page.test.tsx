import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ loginHash: vi.fn(), loginLdap: vi.fn(), fetchMeAs: vi.fn() }))
vi.mock('~/api/auth', async (orig) => ({ ...(await orig<object>()), ...auth }))
const boot = vi.hoisted(() => ({ reboot: vi.fn() }))
vi.mock('~/shell/bootstate', async (orig) => ({ ...(await orig<object>()), ...boot }))

import { render as renderRaw } from 'solid-js/web'
import { locale, setLocale } from '~/i18n'
import { InitPage } from '~/pages/login/InitPage'
import { LoginPage } from '~/pages/login/LoginPage'
import { Icon, type IconName } from '~/ui/Icon'
import { initRouter, loc } from '~/state/router'
import { setStoredPassword, storedPasswordFor } from '~/state/files'
import { boot as boot_, isGuest, setToken, token } from '~/state/session'
import { initViewport } from '~/state/viewport'
import { useNarrow } from '../viewport'

beforeEach(() => {
  localStorage.clear()
  auth.loginHash.mockResolvedValue({ code: 200, message: 'success', data: { token: 'TOK' } })
  boot.reboot.mockResolvedValue({ initialized: true, meStatus: 'ok' })
  history.replaceState(null, '', '/@login?redirect=%2Fa')
  initRouter('/')
})
afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  document.querySelectorAll('.toasts').forEach((t) => t.parentElement?.remove())
  await setLocale('zh-CN')
})

/** The markup the Icon component draws for `name`. */
function iconSvg(name: IconName): string {
  const host = document.createElement('div')
  const dispose = renderRaw(() => <Icon name={name} />, host)
  const html = host.querySelector('svg')!.innerHTML
  dispose()
  return html
}

async function signIn() {
  render(() => <LoginPage />)
  fireEvent.input(screen.getByLabelText('用户名'), { target: { value: 'admin' } })
  fireEvent.input(screen.getByLabelText('密码'), { target: { value: 'admin' } })
  fireEvent.submit(document.querySelector('form')!)
}

describe('LoginPage with blocked browser storage', () => {
  it('still signs in, and says the sign-in lasts only until a reload', async () => {
    const denied = () => {
      throw new DOMException('Access is denied', 'SecurityError')
    }
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(denied)
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(denied)
    await signIn()
    await waitFor(() => expect(loc().path).toBe('/a'))
    expect(boot.reboot).toHaveBeenCalledTimes(1)
    expect(token()).toBe('TOK')
    expect(document.querySelector('.toasts')?.textContent).toContain('刷新页面后需要重新登录')
  })
})

describe('LoginPage drops what the previous account left (F01)', () => {
  const GUEST = { id: 2, username: 'guest', base_path: '/', role: 1, permission: 0, disabled: false }
  async function asGuest() {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const p = new URL(url).pathname.replace(/^.*\/api/, '')
      const data = p === '/me' ? GUEST : p === '/public/init_status' ? { initialized: true } : {}
      return new Response(JSON.stringify({ code: 200, message: 'success', data }))
    }))
    await boot_()
    expect(isGuest()).toBe(true)
    setStoredPassword('/本地存储/加密', 'pw1')
  }
  afterEach(() => vi.unstubAllGlobals())

  it('signing in after browsing as the guest starts clean', async () => {
    await asGuest()
    await signIn()
    await waitFor(() => expect(loc().path).toBe('/a'))
    expect(storedPasswordFor('/本地存储/加密')).toBe('')
    expect(sessionStorage.getItem('olw.pwd')).toBeNull()
  })

  it('以访客身份浏览 starts clean too', async () => {
    await asGuest()
    render(() => <LoginPage />)
    fireEvent.click(screen.getByText('以访客身份浏览'))
    expect(loc().path).toBe('/a')
    expect(storedPasswordFor('/本地存储/加密')).toBe('')
  })
})

describe('/@login?token= while someone is signed in (F29)', () => {
  const ADMIN = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }
  const ATTACKER = { id: 7, username: 'attacker', base_path: '/', role: 0, permission: 8, disabled: false }
  async function signedInAs(user: typeof ADMIN | null) {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const p = new URL(url).pathname.replace(/^.*\/api/, '')
      const body = p === '/me' ? (user ? { code: 200, message: '', data: user } : { code: 401, message: 'Guest user is disabled', data: null })
        : { code: 200, message: 'success', data: p === '/public/init_status' ? { initialized: true } : {} }
      return new Response(JSON.stringify(body))
    }))
    setToken(user ? 'VICTIM' : '')
    await boot_()
    history.replaceState(null, '', '/@login?token=EVIL&redirect=%2Fhome')
    initRouter('/')
  }
  afterEach(() => vi.unstubAllGlobals())

  it('asks first, naming both accounts; 取消 keeps the session', async () => {
    await signedInAs(ADMIN)
    auth.fetchMeAs.mockResolvedValue({ code: 200, message: '', data: ATTACKER })
    render(() => <LoginPage />)
    const dlg = await screen.findByRole('dialog')
    expect(dlg.textContent).toContain('admin')
    expect(dlg.textContent).toContain('attacker')
    expect(auth.fetchMeAs).toHaveBeenCalledWith('EVIL')
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    await waitFor(() => expect(loc().path).toBe('/home'))
    expect(token()).toBe('VICTIM')
    expect(boot.reboot).not.toHaveBeenCalled()
  })

  it('switches only once the user agrees', async () => {
    await signedInAs(ADMIN)
    auth.fetchMeAs.mockResolvedValue({ code: 200, message: '', data: ATTACKER })
    render(() => <LoginPage />)
    await screen.findByRole('dialog')
    fireEvent.click(document.querySelector('.dlg-foot .btn.primary')!)
    await waitFor(() => expect(loc().path).toBe('/home'))
    expect(token()).toBe('EVIL')
    expect(boot.reboot).toHaveBeenCalledTimes(1)
  })

  it('ignores a token the backend refuses', async () => {
    await signedInAs(ADMIN)
    auth.fetchMeAs.mockResolvedValue({ code: 401, message: 'token is invalidated', data: null })
    render(() => <LoginPage />)
    await waitFor(() => expect(loc().path).toBe('/home'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(token()).toBe('VICTIM')
  })

  it('takes it at once when nobody is signed in: the SSO callback', async () => {
    await signedInAs(null)
    render(() => <LoginPage />)
    await waitFor(() => expect(loc().path).toBe('/home'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(token()).toBe('EVIL')
    expect(auth.fetchMeAs).not.toHaveBeenCalled()
  })
})

describe('SSO button follows sso_login_platform (F08)', () => {
  async function withSettings(platform: string) {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const p = new URL(url).pathname.replace(/^.*\/api/, '')
      const data = p === '/public/settings' ? { sso_login_enabled: 'true', sso_login_platform: platform } : p === '/public/init_status' ? { initialized: true } : null
      return new Response(JSON.stringify(p === '/me' ? { code: 401, message: 'Guest user is disabled', data: null } : { code: 200, message: 'success', data }))
    }))
    setToken('')
    await boot_()
    render(() => <LoginPage />)
  }
  afterEach(() => vi.unstubAllGlobals())
  const ssoButton = () => document.querySelector('.auth-alt .btn') as HTMLElement

  it.each([
    ['Github', '使用 GitHub 登录', 'github'],
    ['Microsoft', '使用 Microsoft 登录', 'microsoft'],
    ['Google', '使用 Google 登录', 'google'],
    ['Dingtalk', '使用钉钉登录', 'dingtalk'],
  ])('%s: its name and icon', async (platform, label, icon) => {
    await withSettings(platform)
    expect(ssoButton().textContent).toBe(label)
    expect(ssoButton().querySelector('svg')!.innerHTML).toBe(iconSvg(icon as IconName))
  })

  it.each([['Casdoor'], ['OIDC'], ['']])('%s: the generic sign-in icon, as the old frontend', async (platform) => {
    await withSettings(platform)
    expect(ssoButton().querySelector('svg')!.innerHTML).toBe(iconSvg('login'))
    expect(ssoButton().textContent).toBe(platform ? `使用 ${platform} 登录` : '单点登录')
  })

  it('Feishu uses login.sso_feishu in both zh-CN and en', async () => {
    await withSettings('Feishu')
    expect(ssoButton().querySelector('svg')!.innerHTML).toBe(iconSvg('login'))
    expect(ssoButton().textContent).toBe('使用飞书登录')
    await setLocale('en')
    expect(ssoButton().textContent).toBe('Sign in with Feishu')
  })
})

describe('LoginPage and InitPage language switcher', () => {
  it('switches language directly from LoginPage', async () => {
    render(() => <LoginPage />)
    const toggle = screen.getByRole('button', { name: '切换语言' })
    expect(toggle.textContent).toBe('EN')
    fireEvent.click(toggle)
    await waitFor(() => expect(locale()).toBe('en'))
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Switch language' }).textContent).toBe('中文')
  })

  it('switches language directly from InitPage', async () => {
    render(() => <InitPage />)
    const toggle = screen.getByRole('button', { name: '切换语言' })
    fireEvent.click(toggle)
    await waitFor(() => expect(locale()).toBe('en'))
    expect(screen.getByRole('heading', { name: 'Set up OpenList' })).toBeTruthy()
  })
})

describe('a sign-in that cannot reach the server (T15 carry-over)', () => {
  it('says so in the words every other failure uses: 无法连接到服务器', async () => {
    auth.loginHash.mockResolvedValue({ code: 0, message: '无法连接到服务器' })
    await signIn()
    expect((await screen.findByRole('alert')).textContent).toBe('无法连接到服务器')
    expect(boot.reboot).not.toHaveBeenCalled()
  })

  it('the dictionaries keep one wording only', async () => {
    const { zh } = await import('~/i18n/zh-CN')
    const { en } = await import('~/i18n/en')
    expect('login.network_error' in zh).toBe(false)
    expect('login.network_error' in en).toBe(false)
    expect([zh['common.network_error'], en['common.network_error']]).toEqual(['无法连接到服务器', 'Can’t reach the server'])
  })
})

describe('LoginPage and InitPage mobile behavior', () => {
  afterEach(() => {
    initViewport(undefined)
    vi.unstubAllGlobals()
  })

  it('skips autofocus on coarse pointer devices for LoginPage and InitPage', () => {
    vi.stubGlobal('matchMedia', vi.fn((q: string) => ({
      matches: q.includes('pointer: coarse'),
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    })))
    const r1 = render(() => <LoginPage />)
    expect(document.activeElement).not.toBe(screen.getByLabelText('用户名'))
    r1.unmount()

    render(() => <InitPage />)
    expect(document.activeElement).not.toBe(screen.getByLabelText('密码'))
  })

  it('InitPage shows an inline length hint when password is 1-3 characters', () => {
    render(() => <InitPage />)
    const pwd = screen.getByLabelText('密码')
    expect(screen.queryByText('密码至少需要 4 个字符')).toBeNull()
    fireEvent.input(pwd, { target: { value: '123' } })
    expect(screen.getByRole('alert').textContent).toContain('密码至少需要 4 个字符')
    fireEvent.input(pwd, { target: { value: '1234' } })
    expect(screen.queryByText('密码至少需要 4 个字符')).toBeNull()
  })
})

describe('SSO navigation follows backend compatibility mode', () => {
  const layouts = [
    { name: 'desktop', narrow: false, coarse: false },
    { name: 'phone', narrow: true, coarse: true },
    { name: 'narrow desktop', narrow: true, coarse: false },
    { name: 'touch tablet', narrow: false, coarse: true },
  ]
  let navigation: Pick<Location, 'href' | 'origin' | 'pathname' | 'search'>

  beforeEach(() => {
    const browserLocation = window.location
    navigation = {
      href: browserLocation.href,
      origin: browserLocation.origin,
      get pathname() { return browserLocation.pathname },
      get search() { return browserLocation.search },
    }
    vi.stubGlobal('location', navigation)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    initViewport(undefined)
  })

  async function withCompatibility(enabled: boolean) {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const p = new URL(url).pathname.replace(/^.*\/api/, '')
      const data = p === '/public/settings'
        ? { sso_login_enabled: 'true', sso_login_platform: 'OIDC', sso_compatibility_mode: String(enabled) }
        : p === '/public/init_status' ? { initialized: true } : null
      return new Response(JSON.stringify(p === '/me' ? { code: 401, message: 'Guest user is disabled', data: null } : { code: 200, message: 'success', data }))
    }))
    setToken('')
    await boot_()
    render(() => <LoginPage />)
  }

  function setLayout(layout: typeof layouts[number]) {
    useNarrow(layout.narrow)
    vi.stubGlobal('matchMedia', vi.fn((q: string) => ({
      matches: q === '(pointer: coarse)' && layout.coarse,
      addEventListener: () => {},
      removeEventListener: () => {},
    })))
  }

  it.each(layouts)('opens a popup on $name when compatibility mode is off', async (layout) => {
    setLayout(layout)
    const initialHref = navigation.href
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({} as Window)
    await withCompatibility(false)
    fireEvent.click(screen.getByRole('button', { name: /OIDC/ }))
    expect(openSpy).toHaveBeenCalledExactlyOnceWith(location.origin + '/api/auth/sso?method=sso_get_token', 'authPopup', 'width=500,height=600')
    expect(navigation.href).toBe(initialHref)
  })

  it.each(layouts)('navigates in the same page on $name when compatibility mode is on', async (layout) => {
    setLayout(layout)
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null)
    await withCompatibility(true)
    fireEvent.click(screen.getByRole('button', { name: /OIDC/ }))
    expect(openSpy).not.toHaveBeenCalled()
    expect(navigation.href).toBe(location.origin + '/api/auth/sso?method=sso_get_token')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each(['zh-CN', 'en'] as const)('shows a %s warning without navigating when blocked, and clears it on retry', async (language) => {
    setLayout(layouts[1])
    await setLocale(language)
    const initialHref = navigation.href
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null)
    await withCompatibility(false)
    fireEvent.click(screen.getByRole('button', { name: /OIDC/ }))
    expect(screen.getByRole('alert').textContent).toBe(language === 'zh-CN'
      ? '登录窗口被浏览器拦截，请允许本站弹出窗口后重试。'
      : 'The sign-in window was blocked. Allow pop-ups for this site and try again.')
    expect(navigation.href).toBe(initialHref)
    expect(token()).toBe('')
    expect(boot.reboot).not.toHaveBeenCalled()

    openSpy.mockReturnValue({} as Window)
    fireEvent.click(screen.getByRole('button', { name: /OIDC/ }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(navigation.href).toBe(initialHref)
    expect(openSpy).toHaveBeenCalledTimes(2)
  })

  it('finishes a phone popup sign-in when the backend posts its token', async () => {
    setLayout(layouts[1])
    vi.spyOn(window, 'open').mockReturnValue({} as Window)
    await withCompatibility(false)
    fireEvent.click(screen.getByRole('button', { name: /OIDC/ }))
    window.dispatchEvent(new MessageEvent('message', { origin: location.origin, data: { token: 'SSO_TOKEN' } }))
    await waitFor(() => expect(loc().path).toBe('/a'))
    expect(token()).toBe('SSO_TOKEN')
    expect(boot.reboot).toHaveBeenCalledTimes(1)
  })
})
