import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'

// The viewer's own chunk cannot be fetched (a deploy replaced it, or the network dropped).
vi.mock('~/pages/viewer/Viewer', () => {
  throw new Error('Failed to fetch dynamically imported module')
})

import { ViewerLayer } from '~/pages/files/ViewerLayer'

afterEach(() => cleanup())

const layer = () => {
  const onClose = vi.fn()
  render(() => <ViewerLayer path="/a/f.txt" edit={false} writable onSwitch={vi.fn()} onClose={onClose} />)
  return onClose
}

describe('ViewerLayer', () => {
  it('covers the list at once and takes the keys while the viewer loads', () => {
    const onClose = layer()
    const shade = screen.getByRole('dialog')
    expect(document.activeElement).toBe(shade)
    fireEvent.keyDown(shade, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledWith(true)
  })

  it('says so when the viewer cannot be loaded, instead of a blank cover', async () => {
    const onClose = layer()
    expect(await screen.findByText('无法打开查看器')).toBeTruthy()
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: '关闭' }))
    expect(onClose).toHaveBeenCalledWith(false)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    await waitFor(() => expect(onClose).toHaveBeenLastCalledWith(true))
  })

  it('gives advice in the UI language, not the browser error in English (F47)', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    layer()
    await screen.findByText('无法打开查看器')
    const hint = document.querySelector('.vw-card-hint')!.textContent
    expect(hint).toBe('可能是网络中断，或网站刚刚更新：刷新页面后再试')
    expect(quiet).toHaveBeenCalled() // the error itself is in the console
    quiet.mockRestore()
  })
})
