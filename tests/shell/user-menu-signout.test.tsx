import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const boot = vi.hoisted(() => ({ signOut: vi.fn() }))
vi.mock('~/shell/bootstate', async (orig) => ({ ...(await orig<object>()), ...boot }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => ({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }),
  isGuest: () => false,
}))
const mp = vi.hoisted(() => ({ uploadFile: vi.fn() }))
vi.mock('~/api/multipart', async (orig) => ({ ...(await orig<object>()), ...mp }))

import { UserMenu } from '~/shell/UserMenu'
import { uploadQueue } from '~/state/uploads'

beforeEach(() => {
  boot.signOut.mockResolvedValue({ initialized: true, meStatus: 'ok' })
  mp.uploadFile.mockImplementation(() => new Promise(() => {}))
})
afterEach(() => {
  cleanup()
  uploadQueue.reset?.()
})

const signOutItem = async () => {
  fireEvent.click(document.querySelector('.topbar-user')!)
  fireEvent.click(await screen.findByText('退出登录'))
}

describe('signing out with uploads running (F28)', () => {
  it('asks first; 取消 keeps the uploads and the session', async () => {
    render(() => <UserMenu />)
    uploadQueue.enqueue([{ file: new File(['x'], 'a.txt'), relPath: 'a.txt' }], '/d', { overwrite: false, asTask: false })
    await signOutItem()
    const dlg = await screen.findByRole('dialog')
    expect(dlg.textContent).toContain('1')
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(boot.signOut).not.toHaveBeenCalled()
    expect(uploadQueue.activeCount()).toBe(1)
  })

  it('confirmed: the uploads are canceled and cleared, then the user is signed out', async () => {
    render(() => <UserMenu />)
    uploadQueue.enqueue([{ file: new File(['x'], 'a.txt'), relPath: 'a.txt' }], '/d', { overwrite: false, asTask: false })
    await signOutItem()
    await screen.findByRole('dialog')
    fireEvent.click(document.querySelector('.dlg-foot .btn.danger')!)
    await waitFor(() => expect(boot.signOut).toHaveBeenCalledTimes(1))
    expect(uploadQueue.uploads()).toEqual([])
  })

  it('signs out at once when nothing is uploading', async () => {
    render(() => <UserMenu />)
    await signOutItem()
    await waitFor(() => expect(boot.signOut).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
