import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData, Obj } from '~/api/types'

// F41: failures and the viewer's file changes reach screen readers (live regions), not only the eye.
const auth = vi.hoisted(() => ({ loginHash: vi.fn(), initSetup: vi.fn() }))
vi.mock('~/api/auth', async (orig) => ({ ...(await orig<object>()), ...auth }))
const api = vi.hoisted(() => ({ fsList: vi.fn(), fsGet: vi.fn(), fsDirs: vi.fn(), fsSearch: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => ({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }),
  can: () => true,
  token: () => 'tok',
}))

import { FilePage } from '~/pages/files/FilePage'
import { SearchResults } from '~/pages/files/SearchResults'
import { InitPage } from '~/pages/login/InitPage'
import { LoginPage } from '~/pages/login/LoginPage'
import { Viewer } from '~/pages/viewer/Viewer'
import { dir } from '~/state/files'
import { initRouter } from '~/state/router'
import { search } from '~/state/search'
import { prepareToasts, toast } from '~/ui/Toast'

const obj = (name: string, is_dir = false): Obj => ({ name, size: 5, is_dir, modified: '', created: '', sign: 'sg', thumb: '', type: is_dir ? 1 : 0 })
const live = (el: Element) => el.closest('[role=alert], [role=status], [aria-live]')

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  api.fsDirs.mockResolvedValue({ code: 200, message: '', data: [] })
  history.replaceState(null, '', '/')
  initRouter('/')
})
afterEach(() => {
  cleanup()
  search.stop()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('failures are announced', () => {
  it('a refused sign-in is an alert; focus stays in the field', async () => {
    auth.loginHash.mockResolvedValue({ code: 400, message: 'password is incorrect', data: null })
    history.replaceState(null, '', '/@login')
    initRouter('/')
    render(() => <LoginPage />)
    fireEvent.input(screen.getByLabelText('用户名'), { target: { value: 'admin' } })
    const pw = screen.getByLabelText('密码')
    fireEvent.input(pw, { target: { value: 'nope' } })
    pw.focus()
    fireEvent.submit(document.querySelector('form')!)
    const msg = await screen.findByText(/password is incorrect|密码错误|用户名或密码错误/)
    expect(live(msg)?.getAttribute('role')).toBe('alert')
    expect(document.activeElement).toBe(pw)
  })

  it('the setup page: the mismatch hint is announced and described on the field; a failure is an alert', async () => {
    auth.initSetup.mockResolvedValue({ code: 500, message: 'setup failed', data: null })
    render(() => <InitPage />)
    const pw = screen.getByLabelText('密码')
    const confirm = screen.getByLabelText('确认密码')
    fireEvent.input(pw, { target: { value: 'abcd' } })
    fireEvent.input(confirm, { target: { value: 'abce' } })
    const hint = screen.getByText('两次输入的密码不一致')
    expect(live(hint)).not.toBeNull()
    expect(confirm.getAttribute('aria-invalid')).toBe('true')
    expect(confirm.getAttribute('aria-describedby')).toBe(hint.id)
    fireEvent.input(confirm, { target: { value: 'abcd' } })
    fireEvent.submit(document.querySelector('form')!)
    expect(live(await screen.findByText('setup failed'))?.getAttribute('role')).toBe('alert')
  })

  it('a folder that cannot be listed: the failure card is an alert', async () => {
    api.fsGet.mockResolvedValue({ code: 200, message: '', data: { ...obj('a', true), raw_url: '', readme: '', header: '', provider: 'Local', related: null } })
    api.fsList.mockResolvedValue({ code: 500, message: 'storage offline', data: null })
    history.replaceState(null, '', '/a')
    initRouter('/')
    render(() => <FilePage />)
    expect(live(await screen.findByText(/storage offline/))?.getAttribute('role')).toBe('alert')
  })

  it('a failed search: an alert', async () => {
    api.fsSearch.mockResolvedValue({ code: 500, message: 'search not available', data: null })
    void search.start('/', 'x')
    render(() => <SearchResults view={{ objs: [], sel: { selected: new Set(), anchor: null, cursor: null }, dispatch: () => {}, hrefOf: () => '', onOpen: () => {} }} />)
    expect(live(await screen.findByText(/search not available/))?.getAttribute('role')).toBe('alert')
  })

  it('toasts: the polite region is on the page before the first one, so that one is read too', () => {
    prepareToasts()
    const region = document.querySelector('.toasts')!
    expect(region.getAttribute('aria-live')).toBe('polite')
    expect(region.children).toHaveLength(0)
    toast.error('copy failed')
    expect(document.querySelector('.toasts')).toBe(region)
    expect(region.textContent).toContain('copy failed')
  })
})

describe("the viewer's file changes are announced", () => {
  it('the name and n / total sit in a polite atomic live region that follows ←/→', async () => {
    const got = (name: string): FsGetData => ({ ...obj(name), raw_url: `http://h/p/a/${name}`, readme: '', header: '', provider: 'Local', related: null })
    api.fsGet.mockImplementation(async (p: string) => ({ code: 200, message: '', data: got(p.slice(p.lastIndexOf('/') + 1)) }))
    api.fsList.mockResolvedValue({ code: 200, message: '', data: { content: [obj('a.bin'), obj('b.bin')], total: 2, readme: '', header: '', write: true, provider: 'Local' } })
    await dir.open('/a', { refresh: true })
    const [p, setP] = createSignal('/a/a.bin')
    render(() => <Viewer path={p()} writable onSwitch={(to) => setP(to)} onClose={() => {}} />)
    const name = await screen.findByText('a.bin', { selector: '.vw-name' })
    const region = live(name) as HTMLElement
    expect(region?.getAttribute('aria-live')).toBe('polite')
    expect(region.getAttribute('aria-atomic')).toBe('true')
    expect(region.textContent).toContain('1 / 2')
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' })
    await waitFor(() => expect(region.textContent).toContain('b.bin'))
    expect(region.textContent).toContain('2 / 2')
  })
})
