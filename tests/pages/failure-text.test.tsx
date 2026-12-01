import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UploadHooks } from '~/api/upload'

// F47 / F51: failures made by the client (or a proxy's bare answer) read in the UI's language, never empty.
const fs = vi.hoisted(() => ({ fsSearch: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...fs }))

import { multipartUpload, type MpIo } from '~/api/multipart'
import { streamUpload } from '~/api/upload'
import { SearchResults } from '~/pages/files/SearchResults'
import { LoginPage } from '~/pages/login/LoginPage'
import { passkeyLogin } from '~/pages/login/passkey'
import { initRouter } from '~/state/router'
import { search } from '~/state/search'
import { createUploadQueue } from '~/state/uploads'

const hooks = (): UploadHooks => ({ onProgress: () => {}, onStatus: () => {}, signal: new AbortController().signal })
const flush = () => new Promise((r) => setTimeout(r, 0))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('client-made failure text', () => {
  beforeEach(() => {
    history.replaceState(null, '', '/@login')
    initRouter('/')
  })

  it('the login page shows a bare 502 from a proxy instead of nothing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>502 Bad Gateway</html>', { status: 502 })))
    render(() => <LoginPage />)
    fireEvent.input(screen.getByLabelText('用户名'), { target: { value: 'admin' } })
    fireEvent.input(screen.getByLabelText('密码'), { target: { value: 'admin' } })
    fireEvent.submit(document.querySelector('form')!)
    await waitFor(() => expect(document.querySelector('.infobar')?.textContent).toBe('请求失败（HTTP 502）'))
  })

  it('a stream upload answered with a bare HTTP error', async () => {
    class FakeXhr {
      status = 413
      responseText = '<html>413 Request Entity Too Large</html>'
      upload = {}
      onload?: () => void
      open() {}
      setRequestHeader() {}
      send() {
        queueMicrotask(() => this.onload?.())
      }
      abort() {}
    }
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    await expect(streamUpload(new File(['x'], 'a'), '/a', { overwrite: false, asTask: false, password: '' }, hooks())).rejects.toThrow('请求失败（HTTP 413）')
  })

  it('a multipart session the server marks failed without saying why', async () => {
    const snap = { upload_id: 'u', state: 'receiving', attempt: 0, path: '/a', size: 3 * 1024 * 1024, chunk_size: 1024 * 1024, total_chunks: 3, received: [], received_bytes: 0, frontier: 0, storage_progress: 0 }
    const io: MpIo = {
      post: async (path) => (path.endsWith('/init') ? { code: 200, message: '', data: snap } : undefined),
      put: async () => undefined, // the chunk never lands
      get: async () => ({ code: 200, message: '', data: { ...snap, state: 'failed_permanent' } }),
      sleep: async () => {},
    }
    const file = new File([new Uint8Array(3 * 1024 * 1024)], 'big.bin')
    await expect(multipartUpload(file, '/a', { overwrite: false, asTask: false, password: '', chunkMB: 1 }, hooks(), io)).rejects.toThrow('上传失败')
  })

  it('a multipart chunk that the storage never takes', async () => {
    const snap = { upload_id: 'u', state: 'receiving', attempt: 0, path: '/a', size: 2 * 1024 * 1024, chunk_size: 1024 * 1024, total_chunks: 2, received: [], received_bytes: 0, frontier: 0, storage_progress: 0 }
    const io: MpIo = {
      post: async (path) => (path.endsWith('/init') ? { code: 200, message: '', data: snap } : undefined),
      put: async () => ({ code: 429, message: 'busy', data: null }),
      get: async () => ({ code: 200, message: '', data: snap }),
      sleep: async () => {},
    }
    const file = new File([new Uint8Array(2 * 1024 * 1024)], 'big.bin')
    await expect(multipartUpload(file, '/a', { overwrite: false, asTask: false, password: '', chunkMB: 1 }, hooks(), io)).rejects.toThrow('存储写入太慢，上传已停止')
  })

  it('an upload failing with something that is not an Error', async () => {
    const q = createUploadQueue({ uploadFn: () => Promise.reject({ weird: true }), onFinished: () => {}, passwordFor: () => '' })
    q.enqueue([{ file: new File(['x'], 'a'), relPath: 'a' }], '/d', { overwrite: false, asTask: false })
    await flush()
    expect(q.uploads()[0]!.error).toBe('操作失败')
  })

  it('a passkey the browser fails with its own (English) error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ code: 200, message: '', data: { session: 's', options: { publicKey: {} } } }))))
    vi.stubGlobal('PublicKeyCredential', { parseRequestOptionsFromJSON: () => ({}) })
    vi.stubGlobal('navigator', { ...navigator, credentials: { get: () => Promise.reject(new DOMException('The operation is insecure.', 'SecurityError')) } })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const r = await passkeyLogin('admin', false, new AbortController().signal)
    expect(r).toEqual({ kind: 'error', message: '通行密钥登录失败' })
  })

  it('a failed search says the search failed, not the folder', async () => {
    fs.fsSearch.mockResolvedValue({ code: 500, message: 'search not available', data: null })
    await search.start('/', 'x')
    render(() => <SearchResults view={{ objs: [] } as never} />)
    expect(document.querySelector('.infobar')?.textContent).toBe('搜索失败: search not available')
    search.stop()
  })
})
