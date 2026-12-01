import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// F38 / F16: the folder tree works from the keyboard (roving tabindex, arrows, Home/End, Enter/Space), wherever it is.
let tree: Record<string, string[]> = {}
const fsDirs = vi.fn(async (p: string) => ({ code: 200, message: '', data: (tree[p] ?? []).map((name) => ({ name, modified: '' })) }))
vi.mock('~/api/fs', () => ({ fsDirs: (p: string) => fsDirs(p), fsList: vi.fn(), fsGet: vi.fn() }))

import { copyMoveDialog } from '~/pages/files/dialogs/CopyMoveDialog'
import { TreePane } from '~/pages/files/TreePane'
import { setPref } from '~/state/prefs'
import { resetAccount } from '~/state/session'
import { initViewport } from '~/state/viewport'
import { pickFolder } from '~/ui/FolderPicker'
import { FolderTree } from '~/ui/FolderTree'
import { useNarrow } from '../viewport'

const flush = () => new Promise((r) => setTimeout(r, 0))
const items = () => [...document.querySelectorAll<HTMLElement>('[role=treeitem]')]
const item = (name: string) => items().find((n) => n.querySelector('.tn')?.textContent === name)!
const names = () => items().map((n) => n.querySelector('.tn')!.textContent)
const tabbable = () => items().filter((n) => n.tabIndex === 0)
const key = (k: string, el = document.activeElement as HTMLElement) => fireEvent.keyDown(el, { key: k })
/** What Tab reaches inside `box`, in order (the dialogs' and the drawer's own rule, ui/focus.ts). */
const stops = (box: Element) => [...box.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])')]

beforeEach(() => {
  resetAccount() // the tree's nodes start empty
  setPref('expanded', [])
  localStorage.clear()
  sessionStorage.clear()
  fsDirs.mockClear()
  tree = { '/': ['a', 'b'], '/a': ['a1', 'a2'], '/a/a1': [], '/a/a2': [], '/b': [] }
})
afterEach(() => {
  cleanup()
  initViewport(undefined)
  document.body.innerHTML = ''
})

async function mount(current = '/', onSelect = vi.fn()) {
  render(() => <FolderTree current={current} onSelect={onSelect} />)
  await flush()
  return onSelect
}

describe('FolderTree from the keyboard', () => {
  it('is one Tab stop (the current folder), with levels and positions for screen readers', async () => {
    setPref('expanded', ['/a', '/b'])
    await mount('/a/a2')
    await flush()
    expect(names()).toEqual(['全部文件', 'a', 'a1', 'a2', 'b'])
    expect(tabbable()).toEqual([item('a2')])
    expect(items().map((n) => n.getAttribute('aria-level'))).toEqual(['1', '2', '3', '3', '2'])
    expect(item('a2').getAttribute('aria-posinset')).toBe('2')
    expect(item('a2').getAttribute('aria-setsize')).toBe('2')
    expect(item('b').getAttribute('aria-posinset')).toBe('2')
    expect(item('a').getAttribute('aria-expanded')).toBe('true')
    expect(item('a1').getAttribute('aria-expanded')).toBe('false') // not looked into yet: it may have folders
    expect(item('b').getAttribute('aria-expanded')).toBeNull() // looked into, no folders inside: a leaf
  })

  it('↑/↓ and Home/End move between the folders shown; only the focused one is a Tab stop', async () => {
    await mount('/')
    item('全部文件').focus()
    key('ArrowDown')
    expect(document.activeElement).toBe(item('a'))
    expect(tabbable()).toEqual([item('a')])
    key('ArrowDown')
    expect(document.activeElement).toBe(item('b'))
    key('ArrowDown') // the last one stays
    expect(document.activeElement).toBe(item('b'))
    key('Home')
    expect(document.activeElement).toBe(item('全部文件'))
    key('ArrowUp')
    expect(document.activeElement).toBe(item('全部文件'))
    key('End')
    expect(document.activeElement).toBe(item('b'))
  })

  it('→ opens a folder, then goes to its first folder; ← goes to the parent, then closes it', async () => {
    await mount('/')
    item('a').focus()
    key('ArrowRight')
    await flush()
    expect(item('a').getAttribute('aria-expanded')).toBe('true')
    expect(names()).toEqual(['全部文件', 'a', 'a1', 'a2', 'b'])
    expect(document.activeElement).toBe(item('a'))
    key('ArrowRight')
    expect(document.activeElement).toBe(item('a1'))
    key('ArrowDown')
    key('ArrowLeft')
    expect(document.activeElement).toBe(item('a'))
    key('ArrowLeft')
    expect(item('a').getAttribute('aria-expanded')).toBe('false')
    expect(names()).toEqual(['全部文件', 'a', 'b'])
    key('ArrowLeft')
    expect(document.activeElement).toBe(item('全部文件'))
  })

  it('Enter and Space pick the focused folder; arrows alone pick nothing', async () => {
    const onSelect = await mount('/')
    item('全部文件').focus()
    key('ArrowDown')
    expect(onSelect).not.toHaveBeenCalled()
    key('Enter')
    expect(onSelect).toHaveBeenLastCalledWith('/a')
    key('ArrowDown')
    expect(fireEvent.keyDown(item('b'), { key: ' ' })).toBe(false) // the page does not scroll
    expect(onSelect).toHaveBeenLastCalledWith('/b')
  })

  it('a folder that goes away hands the Tab stop back to the current folder', async () => {
    await mount('/a')
    await flush()
    item('b').focus()
    expect(tabbable()).toEqual([item('b')])
    tree['/'] = ['a']
    const { reloadTree } = await import('~/ui/FolderTree')
    await reloadTree(['/'])
    await flush()
    expect(tabbable()).toEqual([item('a')])
  })
})

describe('picking a destination by keyboard (F38)', () => {
  it('复制到: Tab reaches the tree, ↓ then Enter copies into that folder', async () => {
    const result = copyMoveDialog({ mode: 'copy', initial: '/a' })
    await waitFor(() => expect(item('b')).toBeTruthy())
    const dlg = screen.getByRole('dialog')
    const tree = dlg.querySelector<HTMLElement>('[role=tree]')!
    expect(stops(dlg).filter((el) => tree.contains(el))).toEqual([item('a')])
    item('a').focus()
    key('ArrowDown') // a's folders are not open: the next one shown is b
    key('Enter')
    expect(await result).toEqual({ dst: '/b', conflict: 'skip' })
  })

  it('移动到: Space picks without confirming; the footer shows it and 确定 moves there', async () => {
    const result = copyMoveDialog({ mode: 'move', initial: '/' })
    await waitFor(() => expect(item('a')).toBeTruthy())
    item('全部文件').focus()
    key('ArrowDown')
    key(' ')
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(document.querySelector('.picker-path')!.textContent).toBe('/a')
    fireEvent.click(screen.getByRole('button', { name: '确定' }))
    expect(await result).toEqual({ dst: '/a', conflict: 'skip' })
  })

  it('解压 → 选择…: the picker chooses by keyboard too', async () => {
    const result = pickFolder({ title: '选择', initial: '/' })
    await waitFor(() => expect(item('b')).toBeTruthy())
    item('全部文件').focus()
    key('End')
    key('Enter')
    expect(await result).toBe('/b')
  })

  it('the phone drawer: the tree is a Tab stop and Enter opens the folder', async () => {
    useNarrow()
    const onSelect = vi.fn()
    render(() => <TreePane current="/" onSelect={onSelect} drawer={true} onDrawer={() => {}} />)
    await waitFor(() => expect(item('b')).toBeTruthy())
    const drawer = screen.getByRole('dialog')
    expect(stops(drawer).filter((el) => el.getAttribute('role') === 'treeitem')).toEqual([item('全部文件')])
    item('全部文件').focus()
    key('ArrowDown')
    key('Enter')
    expect(onSelect).toHaveBeenCalledWith('/a')
  })

  it('the sidebar: ↓ and Enter open a folder', async () => {
    const onSelect = vi.fn()
    render(() => <TreePane current="/" onSelect={onSelect} drawer={false} onDrawer={() => {}} />)
    await waitFor(() => expect(item('b')).toBeTruthy())
    item('全部文件').focus()
    key('End')
    key('Enter')
    expect(onSelect).toHaveBeenCalledWith('/b')
  })
})
