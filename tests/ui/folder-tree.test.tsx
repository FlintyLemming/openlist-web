import { render } from 'solid-js/web'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fsDirs = vi.fn()
vi.mock('~/api/fs', () => ({ fsDirs: (...a: unknown[]) => fsDirs(...a), fsList: vi.fn() }))

const flush = () => new Promise((r) => setTimeout(r, 0))
const ok = (names: string[]) => ({ code: 200, message: '', data: names.map((name) => ({ name, modified: '' })) })

let host: HTMLElement
let dispose: () => void

beforeEach(() => {
  fsDirs.mockReset()
  localStorage.clear()
  sessionStorage.clear()
  vi.resetModules()
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  dispose?.()
  host.remove()
})

async function mount() {
  const { FolderTree } = await import('~/ui/FolderTree')
  dispose = render(() => <FolderTree current="/" onSelect={() => {}} />, host)
  await flush()
}

describe('FolderTree', () => {
  it('shows a retry control for a failed root and reloads on click', async () => {
    fsDirs.mockResolvedValueOnce({ code: 500, message: 'x', data: null }).mockResolvedValueOnce(ok(['s1']))
    await mount()
    const retry = host.querySelector<HTMLButtonElement>('.tree-fail button')!
    expect(retry).toBeTruthy()
    retry.click()
    await flush()
    expect(host.querySelector('.tree-fail')).toBeNull()
    expect(host.textContent).toContain('s1')
  })

  it('retries a failed node on the next expand', async () => {
    fsDirs.mockImplementation(async (p: string) => (p === '/' ? ok(['s1']) : fsDirs.mock.calls.filter((c) => c[0] === '/s1').length === 1 ? { code: 500, message: 'x', data: null } : ok(['kid'])))
    await mount()
    const arrow = () => host.querySelectorAll<HTMLElement>('.ar')[1]!
    arrow().click() // expand -> fails
    await flush()
    expect(host.textContent).not.toContain('kid')
    arrow().click() // collapse
    arrow().click() // expand again -> retried
    await flush()
    expect(host.textContent).toContain('kid')
  })

  it('retries a failed node after a password is stored', async () => {
    fsDirs.mockImplementation(async (p: string, pwd: string) => (p === '/' ? ok(['s1']) : pwd === 'pw' ? ok(['kid']) : { code: 403, message: 'password', data: null }))
    await mount()
    host.querySelectorAll<HTMLElement>('.ar')[1]!.click()
    await flush()
    expect(host.textContent).not.toContain('kid')
    const { setStoredPassword } = await import('~/state/files')
    setStoredPassword('/s1', 'pw')
    await flush()
    expect(host.textContent).toContain('kid')
  })

  it('reloads open nodes in place and forgets closed ones', async () => {
    let kids = ['a']
    fsDirs.mockImplementation(async (p: string) => (p === '/' ? ok(['s1', 's2']) : ok(p === '/s1' ? kids : ['z'])))
    await mount()
    host.querySelectorAll<HTMLElement>('.ar')[1]!.click() // open /s1
    await flush()
    expect(host.textContent).toContain('a')
    kids = ['a', 'b']
    const { reloadTree } = await import('~/ui/FolderTree')
    await reloadTree(['/s1'])
    await flush()
    expect(host.textContent).toContain('b')
    await reloadTree(['/'])
    await flush()
    const calls = fsDirs.mock.calls.length
    await reloadTree(['/s2']) // never loaded: nothing to do
    expect(fsDirs.mock.calls.length).toBe(calls)
  })

  it('reloads loaded descendants when deep', async () => {
    fsDirs.mockImplementation(async (p: string) => (p === '/' ? ok(['s1']) : ok(['kid'])))
    await mount()
    host.querySelectorAll<HTMLElement>('.ar')[1]!.click()
    await flush()
    fsDirs.mockClear()
    const { reloadTree } = await import('~/ui/FolderTree')
    await reloadTree(['/'], true)
    expect(fsDirs.mock.calls.map((c) => c[0]).sort()).toEqual(['/', '/s1'])
  })
})
