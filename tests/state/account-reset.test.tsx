import { render } from 'solid-js/web'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UploadHooks } from '~/api/upload'

// Sign-out / sign-in in the same tab (F01, F09, F27, F34, F49, F28): nothing the previous account had may reach the next.
const fs = vi.hoisted(() => ({ fsList: vi.fn(), fsDirs: vi.fn(), fsSearch: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...fs }))
const mp = vi.hoisted(() => ({ uploadFile: vi.fn() }))
vi.mock('~/api/multipart', async (orig) => ({ ...(await orig<object>()), ...mp }))

import { get } from '~/api/http'
import { reboot, signOut } from '~/shell/bootstate'
import { clip, setClip } from '~/state/clipboard'
import { dir, setStoredPassword, storedPasswordFor } from '~/state/files'
import { initRouter, navigate, route } from '~/state/router'
import { search } from '~/state/search'
import { dispatchSel, sel } from '~/state/selection'
import { me, resetAccount, setToken, token } from '~/state/session'
import { tasks } from '~/state/tasks'
import { uploadQueue } from '~/state/uploads'
import { FolderTree } from '~/ui/FolderTree'

const flush = () => new Promise((r) => setTimeout(r, 0))
const ok = (data: unknown) => ({ code: 200, message: 'success', data })
const ADMIN = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }
const GUEST = { id: 2, username: 'guest', base_path: '/', role: 1, permission: 0, disabled: false }
const listing = (names: string[]) =>
  ok({ content: names.map((name) => ({ name, size: 1, is_dir: false, modified: '', created: '', sign: '', thumb: '', type: 0 })), total: names.length, readme: '', header: '', write: true, provider: 'Local' })

let host: HTMLElement
let dispose = () => {}
function tree(): string {
  dispose()
  host.innerHTML = ''
  dispose = render(() => <FolderTree current="/" onSelect={() => {}} />, host)
  return host.textContent ?? ''
}

/** The backend: /me answers by token (admin with one, the guest without), and /fs/list for the 401 test. */
function backend(o: { list401?: boolean } = {}) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname.replace(/^.*\/api/, '')
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization
    const body =
      path === '/public/settings' ? ok({}) :
      path === '/public/init_status' ? ok({ initialized: true }) :
      path === '/auth/logout' ? ok(null) :
      path === '/me' ? ok(auth ? ADMIN : GUEST) :
      path === '/task/copy/undone'
        ? ok([{ id: 't1', name: 'copy [/m](/a) to [/m](/b)', creator: 'admin', creator_role: 2, state: 1, status: '', progress: 0, start_time: null, end_time: null, total_bytes: 0, error: '' }]) :
      o.list401 ? { code: 401, message: 'token is invalidated', data: null } : ok(null)
    return new Response(JSON.stringify(body))
  }))
}

/** /fs/dirs '/' as the backend answers it: the admin sees an extra storage. */
const dirsByToken = async () => ok((token() ? ['admin-only'] : ['public']).map((name) => ({ name, modified: '' })))

/** Account A browses: a folder password, a cached listing, the tree, a cut, a selection, a search and an upload. */
async function browseAsAdmin() {
  setToken('A')
  await reboot()
  expect(me()?.username).toBe('admin')
  fs.fsList.mockResolvedValue(listing(['payroll.xlsx']))
  await dir.open('/')
  setStoredPassword('/本地存储/加密', 'pw1')
  fs.fsDirs.mockImplementation(dirsByToken)
  tree()
  await flush()
  expect(host.textContent).toContain('admin-only')
  setClip({ mode: 'cut', dir: '/', names: ['payroll.xlsx'] })
  dispatchSel({ t: 'click', name: 'payroll.xlsx' })
  fs.fsSearch.mockResolvedValue(ok({ content: [], total: 0 }))
  await search.start('/', 'pay')
  const signals: AbortSignal[] = []
  mp.uploadFile.mockImplementation((_f: File, _d: string, _o: unknown, h: UploadHooks) => {
    signals.push(h.signal)
    return new Promise((_, reject) => h.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))
  })
  uploadQueue.enqueue([{ file: new File(['x'], 'A-payslip.pdf'), relPath: 'A-payslip.pdf' }], '/home', { overwrite: false, asTask: false })
  expect(uploadQueue.uploads()).toHaveLength(1)
  await tasks.refreshUndone(['copy'])
  expect(tasks.running()).toBe(1)
  return { signals }
}

function expectNothingLeft() {
  expect(sessionStorage.getItem('olw.pwd')).toBeNull()
  expect(storedPasswordFor('/本地存储/加密/子目录')).toBe('')
  expect(dir.data()).toBeNull()
  expect(clip()).toBeNull()
  expect(sel().selected.size).toBe(0)
  expect(search.query()).toBeNull()
  expect(uploadQueue.uploads()).toHaveLength(0)
  expect(tasks.undone('copy')).toEqual([])
  expect(tasks.running()).toBe(0)
}

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  history.replaceState(null, '', '/')
  initRouter('/')
  host = document.createElement('div')
  document.body.append(host)
  fs.fsList.mockReset()
  fs.fsDirs.mockReset()
  resetAccount() // module state left by the previous test
})
afterEach(() => {
  dispose()
  host.remove()
  vi.unstubAllGlobals()
})

describe('account change', () => {
  it('sign-out drops the folder passwords, listings, tree, clipboard, selection, search and uploads', async () => {
    backend()
    const { signals } = await browseAsAdmin()
    await signOut()
    expect(me()?.username).toBe('guest')
    expectNothingLeft()
    expect(signals[0]!.aborted).toBe(true) // the running upload stopped
    // The guest sees the guest's folders, fetched afresh, and never the admin's cached listing.
    fs.fsList.mockReturnValue(new Promise(() => {}))
    void dir.open('/')
    expect(dir.state().kind).toBe('loading')
    expect(dir.data()).toBeNull()
    tree()
    await flush()
    expect(host.textContent).toContain('public')
    expect(host.textContent).not.toContain('admin-only')
    // and the guest's later requests carry no stored password
    expect(fs.fsList.mock.calls.at(-1)![0].password).toBe('')
  })

  it('a 401 drops them too, after leaving for the login page', async () => {
    backend()
    await browseAsAdmin()
    navigate('/docs')
    backend({ list401: true })
    await new Promise((r) => setTimeout(r, 1100)) // the http client's 401 cool-down
    await get('/fs/list')
    expect(route().name).toBe('login')
    expectNothingLeft()
  })

  it('an answer the tree asked for before the change never lands after it', async () => {
    backend()
    setToken('A')
    await reboot()
    let answer!: (v: unknown) => void
    fs.fsDirs.mockReturnValueOnce(new Promise((r) => (answer = r))).mockImplementation(dirsByToken)
    tree()
    await signOut()
    tree()
    answer(ok([{ name: 'admin-only', modified: '' }])) // the admin's late answer
    await flush()
    expect(host.textContent).toContain('public')
    expect(host.textContent).not.toContain('admin-only')
  })
})
