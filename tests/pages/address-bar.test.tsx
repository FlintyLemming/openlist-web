import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AddressBar } from '~/pages/files/AddressBar'
import { PasswordPrompt } from '~/pages/files/PasswordPrompt'
import { SearchBox } from '~/pages/files/SearchBox'
import { SearchResults } from '~/pages/files/SearchResults'
import { emptySel } from '~/lib/selection'
import { initRouter } from '~/state/router'
import { setFilterText } from '~/state/search'
import { initViewport } from '~/state/viewport'
import { useNarrow } from '../viewport'

vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  setting: (k: string) => (k === 'search_index' ? 'database' : ''),
}))

beforeEach(() => {
  history.replaceState(null, '', '/a/b/c')
  initRouter('/')
})
afterEach(() => {
  cleanup()
  setFilterText('')
  initViewport(undefined)
})

const mount = (path: string, o: { menuOpen?: boolean } = {}) => {
  const onMenu = vi.fn()
  const onRefresh = vi.fn()
  render(() => <AddressBar path={path} onRefresh={onRefresh} onUp={() => {}} onMenu={onMenu} menuOpen={o.menuOpen} />)
  return { onMenu, onRefresh }
}
const tap = () => document.querySelector<HTMLButtonElement>('.path-tap')!

describe('AddressBar on a phone (spec §15)', () => {
  it('shows only the last two crumbs as one tap target', () => {
    useNarrow()
    mount('/a/b/c')
    expect(tap().textContent).toBe('…›b›c')
    expect(tap().querySelector('.last')!.textContent).toBe('c')
    expect(screen.queryByText('全部文件')).toBeNull()
    mount('/')
    expect(screen.getByText('全部文件')).toBeTruthy()
  })

  it('a tap edits the whole path: Enter goes there, Esc brings the crumbs back', () => {
    useNarrow()
    mount('/a/b/c')
    fireEvent.click(tap())
    const input = screen.getByRole('textbox', { name: '路径' }) as HTMLInputElement
    expect(input.value).toBe('/a/b/c')
    expect(document.activeElement).toBe(input)
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(tap()).not.toBeNull()
    fireEvent.click(tap())
    const again = screen.getByRole('textbox', { name: '路径' }) as HTMLInputElement
    fireEvent.input(again, { target: { value: '/a/x' } })
    fireEvent.keyDown(again, { key: 'Enter' })
    expect(location.pathname).toBe('/a/x')
  })

  it('has the folder-tree menu button and ↑, but no back, forward or refresh', () => {
    useNarrow()
    const { onMenu } = mount('/a/b/c', { menuOpen: false })
    const menu = screen.getByRole('button', { name: '打开文件夹树' })
    expect(menu.getAttribute('aria-expanded')).toBe('false')
    expect(menu.getAttribute('aria-haspopup')).toBe('dialog')
    fireEvent.click(menu)
    expect(onMenu).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: '上一级' })).toBeTruthy()
    for (const name of ['后退', '前进', '刷新', '显示或隐藏文件夹树']) expect(screen.queryByRole('button', { name })).toBeNull()
  })

  it('the desktop row is unchanged', () => {
    mount('/a/b/c')
    for (const name of ['显示或隐藏文件夹树', '后退', '前进', '上一级', '刷新', '全部文件', 'a', 'b', 'c']) expect(screen.getByRole('button', { name })).toBeTruthy()
    expect(tap()).toBeNull()
    expect(screen.queryByRole('button', { name: '打开文件夹树' })).toBeNull()
  })

  it('goes through go() and labels the root', () => {
    const go = vi.fn()
    render(() => <AddressBar path="/sub/inner" onRefresh={() => {}} onUp={() => {}} rootLabel="我的分享" go={go} noTree />)
    expect(screen.queryByRole('button', { name: '显示或隐藏文件夹树' })).toBeNull()
    const rootBtn = screen.getByRole('button', { name: '我的分享' })
    fireEvent.click(rootBtn)
    expect(go).toHaveBeenLastCalledWith('/')
    fireEvent.click(screen.getByRole('button', { name: 'sub' }))
    expect(go).toHaveBeenLastCalledWith('/sub')
    expect(location.pathname).toBe('/a/b/c')

    fireEvent.click(document.querySelector('.path')!)
    const input = screen.getByRole('textbox', { name: '路径' }) as HTMLInputElement
    fireEvent.input(input, { target: { value: '/other' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(go).toHaveBeenLastCalledWith('/other')
    expect(location.pathname).toBe('/a/b/c')
  })

  it('exits search mode when committing the current path', () => {
    history.replaceState(null, '', '/a/b/c?q=hello')
    initRouter('/')
    useNarrow()
    mount('/a/b/c')
    fireEvent.click(tap())
    const input = screen.getByRole('textbox', { name: '路径' }) as HTMLInputElement
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(location.search).toBe('')
  })
})

describe('SearchBox, SearchResults and PasswordPrompt on mobile', () => {
  it('shows a clear button, triggers search on pointerDown of the option button, and exits search on empty Enter', () => {
    render(() => <SearchBox path="/a" q="" />)
    const input = screen.getByRole('combobox') as HTMLInputElement
    expect(screen.queryByRole('button', { name: '清除搜索' })).toBeNull()
    fireEvent.focus(input)
    fireEvent.input(input, { target: { value: 'foo' } })
    expect(screen.getByRole('button', { name: '清除搜索' })).toBeTruthy()
    const opt = screen.getByRole('option')
    expect(opt.tagName).toBe('BUTTON')
    fireEvent.pointerDown(opt)
    expect(location.pathname).toBe('/a')
    expect(location.search).toBe('?q=foo')

    cleanup()
    render(() => <SearchBox path="/a" q="foo" />)
    const input2 = screen.getByRole('combobox') as HTMLInputElement
    fireEvent.input(input2, { target: { value: '' } })
    fireEvent.keyDown(input2, { key: 'Enter' })
    expect(location.search).toBe('')
  })

  it('the click ending the option’s press does not reach what the closed menu uncovers (the toolbar’s ⋯ on a phone)', () => {
    const under = document.createElement('button')
    const hit = vi.fn()
    under.addEventListener('click', hit)
    document.body.append(under)
    render(() => <SearchBox path="/a" q="" />)
    const input = screen.getByRole('combobox') as HTMLInputElement
    fireEvent.focus(input)
    fireEvent.input(input, { target: { value: 'foo' } })
    fireEvent.pointerDown(screen.getByRole('option'), { pointerType: 'touch' })
    expect(location.search).toBe('?q=foo')
    expect(screen.queryByRole('option')).toBeNull()
    fireEvent.click(under) // the press ends on whatever is under the finger now
    expect(hit).not.toHaveBeenCalled()
    fireEvent.pointerDown(under, { pointerType: 'touch' })
    fireEvent.click(under)
    expect(hit).toHaveBeenCalledTimes(1)
    under.remove()
  })

  it('a phone’s box hints just 搜索 (the whole hint does not fit); its name stays the whole hint', () => {
    useNarrow()
    render(() => <SearchBox path="/a" q="" />)
    const input = screen.getByRole('combobox', { name: '搜索当前文件夹' }) as HTMLInputElement
    expect(input.placeholder).toBe('搜索')
    cleanup()
    initViewport(undefined)
    render(() => <SearchBox path="/a" q="" />)
    expect((screen.getByRole('combobox') as HTMLInputElement).placeholder).toBe('搜索当前文件夹')
  })

  it('SearchResults renders a narrow banner with an exit button', () => {
    useNarrow()
    const onExit = vi.fn()
    render(() => (
      <SearchResults
        q="aurora"
        onExit={onExit}
        view={{ objs: [], sel: emptySel, dispatch: vi.fn(), hrefOf: () => '#', onOpen: vi.fn() }}
      />
    ))
    expect(screen.getByText('搜索“aurora”')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '退出搜索' }))
    expect(onExit).toHaveBeenCalledTimes(1)
  })

  it('PasswordPrompt includes placeholder and clears old error when re-typing', async () => {
    const onSubmit = vi.fn(async () => {})
    render(() => <PasswordPrompt onSubmit={onSubmit} />)
    const input = screen.getByPlaceholderText('密码') as HTMLInputElement
    fireEvent.input(input, { target: { value: 'wrong' } })
    fireEvent.submit(input.closest('form')!)
    expect(await screen.findByRole('alert')).toBeTruthy()
    fireEvent.input(input, { target: { value: '1' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
