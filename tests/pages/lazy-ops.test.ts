import { beforeEach, describe, expect, it, vi } from 'vitest'

const toast = vi.hoisted(() => ({ info: vi.fn(), success: vi.fn(), error: vi.fn() }))
vi.mock('~/ui/Toast', async (orig) => ({ ...(await orig<object>()), toast }))

import { loadChunk } from '~/pages/files/lazyOps'

beforeEach(() => vi.clearAllMocks())

describe('loadChunk', () => {
  it('shows an error toast and returns null when import() fails, without caching the failure', async () => {
    const mod = { ok: 1 }
    const load = vi.fn<() => Promise<typeof mod>>()
      .mockRejectedValueOnce(new Error('ChunkLoadError'))
      .mockResolvedValueOnce(mod)

    await expect(loadChunk(load)).resolves.toBeNull()
    expect(toast.error).toHaveBeenCalledWith('功能加载失败，请刷新页面后再试')

    await expect(loadChunk(load)).resolves.toBe(mod)
    expect(load).toHaveBeenCalledTimes(2)
  })
})
