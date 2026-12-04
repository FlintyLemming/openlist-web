import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'
import { StatusBar } from '~/pages/files/StatusBar'

const f = (name: string, size: number): Obj => ({ name, size, is_dir: false, modified: '', created: '', sign: '', thumb: '', type: 0 })
const d = (name: string): Obj => ({ ...f(name, 4096), is_dir: true })
const text = (c: HTMLElement) => c.querySelector('.stat')!.textContent

afterEach(cleanup)

describe('StatusBar', () => {
  it('shows the count and, with a selection, its file size plus how many folders it includes', () => {
    const { container, unmount } = render(() => <StatusBar count={12} selected={[f('a', 1024), f('b', 2048)]} />)
    expect(text(container)).toBe('共 12 个项目已选择 2 个项目（3 KB）')
    expect([...container.querySelectorAll('b')].map((b) => b.textContent)).toEqual(['12', '2'])
    // The size is one piece: a phone's selection bar wraps before it, never inside "3 KB".
    expect([...container.querySelectorAll('.nobr')].map((b) => b.textContent)).toEqual(['3 KB'])
    unmount()
    const mixed = render(() => <StatusBar count={12} selected={[d('x'), f('a', 1024), f('b', 2048)]} />)
    expect(text(mixed.container)).toBe('共 12 个项目已选择 3 个项目（3 KB，含 1 个文件夹）')
    mixed.unmount()
    const dirs = render(() => <StatusBar count={12} selected={[d('x'), d('y')]} />)
    expect(text(dirs.container)).toBe('共 12 个项目已选择 2 个项目（含 2 个文件夹）')
  })

  it('shows the pager in pagination mode', () => {
    const go = vi.fn()
    render(() => <StatusBar count={300} selected={[]} pager={{ page: 1, pages: 10, go }} />)
    expect(screen.getByText('第 1 / 10 页')).toBeTruthy()
    expect((screen.getByRole('button', { name: '上一页' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '下一页' }))
    expect(go).toHaveBeenCalledWith(2)
  })
})
