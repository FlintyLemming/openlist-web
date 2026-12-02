import { fireEvent, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** The folders on the server: path → child folder names. */
let tree: Record<string, string[]> = {}
const fsDirs = vi.fn(async (p: string) => (tree[p] ? { code: 200, message: '', data: tree[p]!.map((name) => ({ name, modified: '' })) } : { code: 500, message: 'object not found', data: null }))
const fsRemove = vi.fn(async (dir: string, names: string[]) => {
  tree[dir] = tree[dir]!.filter((n) => !names.includes(n))
  return { code: 200, message: '', data: null }
})
vi.mock('~/api/fs', () => ({ fsDirs: (p: string) => fsDirs(p), fsList: vi.fn(), fsGet: vi.fn(), fsRemove: (d: string, n: string[]) => fsRemove(d, n) }))
const session = vi.hoisted(() => ({ can: (_p: number): boolean => true }))
vi.mock('~/state/session', async (orig) => ({ ...(await orig<object>()), can: (p: number) => session.can(p) }))

import { render } from 'solid-js/web'
import { refreshDirs } from '~/pages/files/ops'
import { TreePane } from '~/pages/files/TreePane'
import { prefs, setPref } from '~/state/prefs'
import { resetAccount } from '~/state/session'
import { FolderTree } from '~/ui/FolderTree'
import { closeMenu } from '~/ui/Menu'

const flush = () => new Promise((r) => setTimeout(r, 0))
let host: HTMLElement
let dispose: (() => void) | undefined

beforeEach(() => {
  resetAccount() // the tree's nodes start empty
  fsDirs.mockClear()
  fsRemove.mockClear()
  localStorage.clear()
  sessionStorage.clear()
  session.can = () => true
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  dispose?.()
  dispose = undefined
  closeMenu()
  document.body.innerHTML = ''
})

const node = (name: string) => [...host.querySelectorAll<HTMLElement>('.ti')].find((n) => n.querySelector('.tn')?.textContent === name)!
const names = () => [...host.querySelectorAll('.tn')].map((n) => n.textContent)

async function mountTree(expanded: string[]) {
  setPref('expanded', expanded)
  dispose = render(() => <FolderTree current="/" onSelect={() => {}} />, host)
  await flush()
  await flush()
}

describe('the folder tree forgets folders that are gone (F35)', () => {
  it('a folder deleted and created again under the same name shows its own (empty) content', async () => {
    tree = { '/': ['a'], '/a': ['X'], '/a/X': ['old-child'] }
    await mountTree(['/a', '/a/X'])
    expect(names()).toContain('old-child')
      tree = { '/': ['a'], '/a': [] }
    await refreshDirs(['/a'], { gone: ['/a/X'] })
    tree = { '/': ['a'], '/a': ['X'], '/a/X': [] }
    await refreshDirs(['/a'])
    await flush()
    expect(names()).toEqual(['全部文件', 'a', 'X'])
      expect(prefs.expanded).toEqual(['/a'])
  })

  it('a folder merged into shows what arrived the next time it is opened', async () => {
    tree = { '/': ['a', 'b'], '/a': ['X'], '/a/X': ['k1'], '/b': ['X'], '/b/X': ['k2'] }
    await mountTree(['/a', '/a/X'])
    expect(names()).toContain('k1')
      tree['/a/X'] = ['k1', 'k2'] // /b/X copied into /a with 合并
    await refreshDirs(['/b', '/a'], { gone: ['/a/X', '/b/X'] })
    node('X').querySelector<HTMLElement>('.ar')!.click()
    await waitFor(() => expect(names()).toContain('k2'))
  })
})

describe('folder tree nodes have the folder menu (F13, spec §8.2)', () => {
  async function mountPane(current: string, onSelect = vi.fn()) {
      setPref('expanded', ['/a'])
        dispose = render(() => <TreePane current={current} onSelect={onSelect} drawer={false} onDrawer={() => {}} />, host)
    await flush()
    await flush()
    return onSelect
  }
  const menuItems = () => [...document.querySelectorAll('[role=menu] [role=menuitem]')].map((m) => m.textContent)
  const rightClick = (el: HTMLElement) => fireEvent.contextMenu(el, { clientX: 10, clientY: 10 })

  it('right-click on a folder node opens the same menu as the folder in the list', async () => {
    tree = { '/': ['a'], '/a': ['X'], '/a/X': [] }
    await mountPane('/')
    expect(rightClick(node('X'))).toBe(false) // the browser's menu is kept away
    const items = menuItems()
    for (const want of ['打开', '在新标签页打开', '复制路径', '重命名', '复制到…', '移动到…', '剪切', '复制', '删除', '详细信息']) {
      expect(items.some((i) => i?.startsWith(want))).toBe(true)
    }
  })

  it('offers only what the user may do; the root node keeps the browser menu', async () => {
    tree = { '/': ['a'], '/a': ['X'], '/a/X': [] }
    session.can = () => false
    await mountPane('/')
    rightClick(node('X'))
    expect(menuItems().some((i) => i?.startsWith('重命名') || i?.startsWith('删除'))).toBe(false)
    expect(menuItems().some((i) => i?.startsWith('打开'))).toBe(true)
      closeMenu()
    expect(rightClick(node('全部文件'))).toBe(true)
  })

  it('deleting the folder on screen from the tree goes to its parent', async () => {
    tree = { '/': ['a'], '/a': ['X'], '/a/X': ['sub'], '/a/X/sub': [] }
    const onSelect = await mountPane('/a/X/sub')
    rightClick(node('X'))
    fireEvent.click([...document.querySelectorAll<HTMLElement>('[role=menu] [role=menuitem]')].find((m) => m.textContent?.startsWith('删除'))!)
    const ok = await waitFor(() => [...document.querySelectorAll<HTMLElement>('[role=dialog] button')].find((b) => b.textContent === '删除')!)
    fireEvent.click(ok)
    await waitFor(() => expect(fsRemove).toHaveBeenCalledWith('/a', ['X']))
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith('/a'))
  })

  it('touch long-press opens a bottom sheet and swallows the trailing click', async () => {
    tree = { '/': ['a'], '/a': ['X'], '/a/X': [] }
    const onSelect = await mountPane('/')
    vi.useFakeTimers()
    try {
      const target = node('X')
      fireEvent.pointerDown(target, { pointerType: 'touch', pointerId: 1, clientX: 20, clientY: 30 })
      vi.advanceTimersByTime(500)
      const menu = document.querySelector('[role=menu]')!
      expect(menu).not.toBeNull()
      expect(menu.classList.contains('sheet')).toBe(true)
      fireEvent.pointerUp(target, { pointerType: 'touch', pointerId: 1, clientX: 20, clientY: 30 })
      fireEvent.click(target)
      expect(onSelect).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})
