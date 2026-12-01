import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { lazyPage } from '~/shell/LazyPage'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('lazyPage', () => {
  it('renders the loaded page component on success', async () => {
    const Page = lazyPage<{ title: string }>(async () => ({
      default: (p) => <div>loaded: {p.title}</div>,
    }))
    render(() => <Page title="transfers" />)
    await waitFor(() => expect(screen.getByText('loaded: transfers')).toBeTruthy())
  })

  it('shows an error card with reload button when loading fails', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const reload = vi.fn()
    const Page = lazyPage(async () => {
      throw new Error('chunk failed')
    }, reload)
    render(() => <Page />)
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy())
    expect(screen.getByText('页面加载失败')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '重新加载' }))
    expect(reload).toHaveBeenCalledTimes(1)
    expect(errSpy).toHaveBeenCalled()
  })
})
