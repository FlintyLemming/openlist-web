import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// F32: a 401 while the text editor holds unsaved edits keeps the editor and its text; signing in again in another tab
// lets the user save here.
import { App } from '~/App'
import { get } from '~/api/http'
import { setBootInfo } from '~/shell/bootstate'
import { initRouter, loc, route } from '~/state/router'
import { setStoredPassword, storedPasswordFor } from '~/state/files'
import { boot, me, setToken, token } from '~/state/session'

const ADMIN = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }
const TESTER = { id: 3, username: 'tester', base_path: '/', role: 0, permission: 1 << 3, disabled: false }
const ok = (data: unknown) => ({ code: 200, message: 'success', data })
const NOPE = { code: 401, message: 'token is invalidated', data: null }
const note = { name: 'note.txt', size: 5, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: 4 }

/** The backend: every API call needs a live token (the restart invalidated 'A'); `puts` records the saves. */
const live = new Set<string>()
const puts: string[] = []
function backend() {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = new URL(url)
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? ''
    if (u.pathname.startsWith('/p/')) return new Response('hello')
    const path = u.pathname.replace(/^.*\/api/, '')
    if (path === '/public/settings') return new Response(JSON.stringify(ok({})))
    if (path === '/public/init_status') return new Response(JSON.stringify(ok({ initialized: true })))
    if (!live.has(auth)) return new Response(JSON.stringify(NOPE))
    if (path === '/fs/put') puts.push(String(init?.body))
    const body =
      path === '/me' ? ok(auth === 'B' ? TESTER : ADMIN) :
      path === '/fs/list' ? ok({ content: [note], total: 1, readme: '', header: '', write: true, provider: 'Local' }) :
      path === '/fs/get' ? ok({ ...note, raw_url: `${location.origin}/p/a/note.txt?sign=sg`, readme: '', header: '', provider: 'Local', related: null }) :
      path === '/fs/dirs' ? ok([]) :
      ok(null)
    return new Response(JSON.stringify(body))
  }))
}

beforeAll(async () => {
  await Promise.all([import('~/pages/viewer/Viewer'), import('~/pages/viewer/TextView')])
}, 60_000)
beforeEach(async () => {
  live.clear()
  live.add('A')
  puts.length = 0
  backend()
  setToken('A')
  history.replaceState(null, '', '/a/note.txt')
  initRouter('/')
  setBootInfo(await boot())
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document.querySelectorAll('.toasts').forEach((t) => t.parentElement?.remove())
})

const calls = () => (fetch as unknown as { mock: { calls: [string, RequestInit?][] } }).mock.calls
const authOf = (i?: RequestInit) => (i?.headers as Record<string, string> | undefined)?.Authorization ?? ''
/** Another tab signs in with `tok` (a live one unless told otherwise): the token lands in localStorage. */
function signInThere(tok: string, valid = true) {
  if (valid) live.add(tok)
  localStorage.setItem('token', tok)
  window.dispatchEvent(new StorageEvent('storage', { key: 'token', newValue: tok }))
}
const editor = () => screen.findByRole('textbox', { name: 'note.txt' }) as Promise<HTMLTextAreaElement>
const save = (el: HTMLElement) => fireEvent.keyDown(el, { key: 's', code: 'KeyS', ctrlKey: true })
const notice = () => document.querySelector('.relogin')

async function editThenLoseTheSession() {
  render(() => <App />)
  const area = await editor()
  await waitFor(() => expect(area.value).toBe('hello'))
  fireEvent.input(area, { target: { value: 'hello, edited' } })
  live.clear() // the backend restarted: every token is invalid now
  save(area)
  await waitFor(() => expect(notice()).not.toBeNull())
  return area
}

describe('a 401 with unsaved edits (F32)', () => {
  it('keeps the editor and its text, drops the token and offers to sign in again in a new tab', async () => {
    const area = await editThenLoseTheSession()
    expect(loc().path).toBe('/a/note.txt')
    expect(route().name).toBe('files')
    expect(area.isConnected).toBe(true)
    expect(area.value).toBe('hello, edited')
    expect(token()).toBe('')
    const link = notice()!.querySelector('a')!
    expect(link.getAttribute('href')).toBe('/@login')
    expect(link.getAttribute('target')).toBe('_blank')
    // a background request answered 401 meanwhile changes nothing
    await new Promise((r) => setTimeout(r, 1100))
    await get('/fs/list')
    expect(loc().path).toBe('/a/note.txt')
    expect((await editor()).value).toBe('hello, edited')
  })

  it('takes over a sign-in of the same account made in another tab, after which the edits save', async () => {
    setStoredPassword('/本地存储/加密', 'pw1')
    const area = await editThenLoseTheSession()
    signInThere('A2')
    await waitFor(() => expect(notice()).toBeNull())
    expect(token()).toBe('A2')
    expect(storedPasswordFor('/本地存储/加密')).toBe('pw1') // still the admin's
    save(area)
    await waitFor(() => expect(puts).toEqual(['hello, edited']))
    expect(area.value).toBe('hello, edited')
  })

  it('another account signing in there is not taken over: nothing is saved under it, and the text stays', async () => {
    setStoredPassword('/本地存储/加密', 'pw1')
    const area = await editThenLoseTheSession()
    const n0 = calls().length
    signInThere('B')
    await waitFor(() => expect(notice()?.textContent).toContain('已登录为 tester'))
    expect(notice()!.textContent).toContain('请在那里退出，以 admin 登录后再保存')
    expect(token()).toBe('')
    expect(me()?.username).toBe('admin')
    expect(storedPasswordFor('/本地存储/加密')).toBe('pw1') // the admin may still sign in and save
    save(area)
    await new Promise((r) => setTimeout(r, 50))
    expect(puts).toEqual([])
    // Nothing ran under the other account's token but the look-up of whose it is.
    expect(calls().slice(n0).filter(([, i]) => authOf(i) === 'B').map(([u]) => new URL(u).pathname)).toEqual(['/api/me'])
    expect(area.isConnected).toBe(true)
    expect(area.readOnly).toBe(false) // the text can still be selected and copied
    expect(area.value).toBe('hello, edited')
    // The admin signs in there: taken over, and the edits save as the admin.
    signInThere('A3')
    await waitFor(() => expect(notice()).toBeNull())
    expect(token()).toBe('A3')
    save(area)
    await waitFor(() => expect(puts).toEqual(['hello, edited']))
  })

  it('the notice stops naming a turned-away account once it signs out there, or a refused token follows it', async () => {
    await editThenLoseTheSession()
    signInThere('B')
    await waitFor(() => expect(notice()?.textContent).toContain('已登录为 tester'))
    // the user signs tester out in the other tab, as the notice says: its token is removed
    localStorage.removeItem('token')
    window.dispatchEvent(new StorageEvent('storage', { key: 'token', oldValue: 'B', newValue: null }))
    await waitFor(() => expect(notice()!.textContent).toContain('登录已失效，修改还没有保存'))
    expect(notice()!.textContent).not.toContain('tester')
    signInThere('B')
    await waitFor(() => expect(notice()?.textContent).toContain('已登录为 tester'))
    signInThere('Y', false) // a token the backend refuses replaces it there
    await waitFor(() => expect(notice()!.textContent).not.toContain('tester'))
    expect(notice()!.textContent).toContain('登录已失效，修改还没有保存')
  })

  it('a token the backend refuses is not taken over: the page and the notice stay as they are', async () => {
    const area = await editThenLoseTheSession()
    signInThere('X', false)
    await waitFor(() => expect(calls().some(([u, i]) => u.endsWith('/api/me') && authOf(i) === 'X')).toBe(true))
    await new Promise((r) => setTimeout(r, 50))
    expect(token()).toBe('')
    expect(me()?.username).toBe('admin')
    expect(loc().path).toBe('/a/note.txt')
    expect(area.isConnected).toBe(true)
    expect(notice()!.textContent).toContain('登录已失效，修改还没有保存')
  })

  it('after another account was turned away and the edits given up, 重新登录 leaves that account’s token alone', async () => {
    await editThenLoseTheSession()
    signInThere('B')
    await waitFor(() => expect(notice()?.textContent).toContain('已登录为 tester'))
    fireEvent.keyDown(document.querySelector('.vw')!, { key: 'Escape' })
    fireEvent.click(await screen.findByRole('button', { name: '放弃修改' }))
    await waitFor(() => expect(document.querySelector('.vw')).toBeNull())
    fireEvent.click(notice()!.querySelector('button')!)
    expect(route().name).toBe('login')
    expect(localStorage.getItem('token')).toBe('B') // the other tab stays signed in
  })

  it('once the edits are given up, 重新登录 goes to the login page in place', async () => {
    await editThenLoseTheSession()
    fireEvent.keyDown(document.querySelector('.vw')!, { key: 'Escape' })
    fireEvent.click(await screen.findByRole('button', { name: '放弃修改' }))
    await waitFor(() => expect(document.querySelector('.vw')).toBeNull())
    const again = notice()!.querySelector<HTMLElement>('button, a')!
    expect(again.tagName).toBe('BUTTON')
    fireEvent.click(again)
    expect(route().name).toBe('login')
    expect(loc().query.get('redirect')).toBe('/a')
    expect(notice()).toBeNull()
  })
})
