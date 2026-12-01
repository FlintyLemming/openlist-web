import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ loginHash: vi.fn(), loginLdap: vi.fn(), fetchMeAs: vi.fn() }))
vi.mock('~/api/auth', async (orig) => ({ ...(await orig<object>()), ...auth }))
const boot = vi.hoisted(() => ({ reboot: vi.fn() }))
vi.mock('~/shell/bootstate', async (orig) => ({ ...(await orig<object>()), ...boot }))

import { LoginPage } from '~/pages/login/LoginPage'
import { initRouter, loc } from '~/state/router'
import { setStoredPassword, storedPasswordFor } from '~/state/files'
import { boot as boot_, isGuest, token } from '~/state/session'

beforeEach(() => {
  localStorage.clear()
  auth.loginHash.mockResolvedValue({ code: 200, message: 'success', data: { token: 'TOK' } })
  boot.reboot.mockResolvedValue({ initialized: true, meStatus: 'ok' })
  history.replaceState(null, '', '/@login?redirect=%2Fa')
  initRouter('/')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  document.querySelectorAll('.toasts').forEach((t) => t.parentElement?.remove())
})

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
