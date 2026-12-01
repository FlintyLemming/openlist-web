import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'

const uploadFile = vi.hoisted(() => vi.fn())
vi.mock('~/api/multipart', () => ({ uploadFile }))
vi.mock('~/pages/files/ops', async (orig) => ({ ...(await orig<object>()), refreshDirs: vi.fn() }))

import { UploadPanel } from '~/pages/files/upload/UploadPanel'
import { initRouter, navigate } from '~/state/router'
import { uploadQueue } from '~/state/uploads'

afterEach(() => {
  cleanup()
  uploadQueue.reset()
  history.replaceState(null, '', '/')
  initRouter('/')
})

const rows = () => [...document.querySelectorAll('.up-row')].map((r) => r.querySelector('.up-name')!.textContent)
const clearButton = () => screen.getByRole('button', { name: '清除已完成' }) as HTMLButtonElement

describe('upload panel: 清除已完成 (spec §8.9)', () => {
  it('clears the completed rows only; a failed row keeps 重试 and can be removed on its own', async () => {
    uploadFile.mockImplementation(async (f: File) => {
      if (f.name === 'bad.txt') throw new Error('storage refused it')
    })
    render(() => <UploadPanel />)
    uploadQueue.enqueue(['ok.txt', 'bad.txt'].map((n) => ({ file: new File(['x'], n), relPath: n })), '/d', { overwrite: false, asTask: false })
    await waitFor(() => expect(screen.getByText('storage refused it')).toBeTruthy())
    fireEvent.click(clearButton())
    expect(rows()).toEqual(['bad.txt'])
    expect(screen.getByRole('button', { name: '重试 bad.txt' })).toBeTruthy()
    expect(clearButton().disabled).toBe(true) // nothing completed left to clear
    fireEvent.click(screen.getByRole('button', { name: '移除 bad.txt' }))
    expect(document.querySelector('.up-panel')).toBeNull()
  })

  it('renders nothing where the transfer page lists local uploads', () => {
    uploadFile.mockReturnValue(new Promise(() => {}))
    history.replaceState(null, '', '/@transfer/upload')
    initRouter('/')
    uploadQueue.enqueue([{ file: new File(['x'], 'a.bin'), relPath: 'a.bin' }], '/d', { overwrite: false, asTask: false })
    render(() => <UploadPanel />)
    expect(document.querySelector('.up-panel')).toBeNull()

    navigate('/@transfer')
    expect(document.querySelector('.up-panel')).toBeNull()

    navigate('/@transfer/offline')
    expect(document.querySelector('.up-panel')).not.toBeNull()
  })
})
