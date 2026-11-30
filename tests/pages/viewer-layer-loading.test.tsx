import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'

// A slow first open: the viewer's chunk does not arrive while the test looks.
vi.mock('~/pages/viewer/Viewer', () => new Promise(() => {}))

import { ViewerLayer } from '~/pages/files/ViewerLayer'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('ViewerLayer while the viewer loads', () => {
  it('shows a spinner after 300 ms, and a close button besides Esc', () => {
    vi.useFakeTimers()
    const onClose = vi.fn()
    render(() => <ViewerLayer path="/a/f.txt" edit={false} writable onSwitch={vi.fn()} onClose={onClose} />)
    expect(screen.queryByRole('status')).toBeNull() // no spinner for a quick load
    vi.advanceTimersByTime(300)
    expect(screen.getByRole('status', { name: /加载中/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '关闭' }))
    expect(onClose).toHaveBeenCalledWith(false)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).toHaveBeenLastCalledWith(true)
  })
})
