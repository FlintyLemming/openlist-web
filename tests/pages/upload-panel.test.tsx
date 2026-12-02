import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'

const uploadFile = vi.hoisted(() => vi.fn())
vi.mock('~/api/multipart', () => ({ uploadFile }))
vi.mock('~/pages/files/ops', async (orig) => ({ ...(await orig<object>()), refreshDirs: vi.fn() }))

import { NetworkError, UploadError } from '~/api/upload'
import { setLocale } from '~/i18n'
import { UploadPanel } from '~/pages/files/upload/UploadPanel'
import { LocalRowCells } from '~/pages/transfer/TaskCells'
import { initRouter, navigate } from '~/state/router'
import { uploadQueue } from '~/state/uploads'

afterEach(async () => {
  cleanup()
  uploadQueue.reset()
  history.replaceState(null, '', '/')
  initRouter('/')
  await setLocale('zh-CN')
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

  it('updates client-generated upload errors live in UploadPanel and LocalRowCells when locale changes', async () => {
    uploadFile.mockImplementation(async (f: File) => {
      if (f.name === 'net.txt') throw new NetworkError('offline')
      if (f.name === 'http.txt') throw new UploadError('common.http_error', { status: 503 })
      throw new Error('backend denied')
    })
    render(() => <UploadPanel />)
    uploadQueue.enqueue(
      ['net.txt', 'http.txt', 'srv.txt'].map((n) => ({ file: new File(['x'], n), relPath: n })),
      '/d',
      { overwrite: false, asTask: false },
    )
    await waitFor(() => {
      expect(screen.getByText('网络错误')).toBeTruthy()
      expect(screen.getByText('请求失败（HTTP 503）')).toBeTruthy()
      expect(screen.getByText('backend denied')).toBeTruthy()
    })

    const netId = uploadQueue.uploads().find((u) => u.name === 'net.txt')!.id
    const cells = render(() => (
      <LocalRowCells
        row={{ kind: 'local', key: `local:${netId}`, id: netId }}
        getItem={(id) => uploadQueue.uploads().find((u) => u.id === id)}
        admin={false}
        onOp={() => {}}
      />
    ))
    expect(cells.container.querySelector('.tt-err')?.textContent).toBe('网络错误')

    await setLocale('en')
    expect(screen.getAllByText('Network error').length).toBe(2)
    expect(screen.getByText('Request failed (HTTP 503)')).toBeTruthy()
    expect(screen.getByText('backend denied')).toBeTruthy()
    expect(cells.container.querySelector('.tt-err')?.textContent).toBe('Network error')
  })
})
