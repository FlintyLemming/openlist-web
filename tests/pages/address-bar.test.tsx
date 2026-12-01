import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AddressBar } from '~/pages/files/AddressBar'
import { initRouter } from '~/state/router'
import { initViewport } from '~/state/viewport'
import { useNarrow } from '../viewport'

beforeEach(() => {
  history.replaceState(null, '', '/a/b/c')
  initRouter('/')
})
afterEach(() => {
  cleanup()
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
})
