import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
vi.mock('~/api/http', () => ({
  request: (...a: unknown[]) => request(...a),
}))

import { indexBuild, indexClear, indexProgress, indexStop, indexUpdate } from '~/api/index'

beforeEach(() => {
  request.mockReset().mockResolvedValue({ code: 200, message: 'success', data: null })
})

describe('index api', () => {
  it('indexProgress sends GET /admin/index/progress and forwards AbortSignal when given', async () => {
    await indexProgress()
    expect(request).toHaveBeenCalledWith('GET', '/admin/index/progress')

    const ac = new AbortController()
    await indexProgress(ac.signal)
    expect(request).toHaveBeenCalledWith('GET', '/admin/index/progress', { signal: ac.signal })
  })

  it('indexBuild sends POST /admin/index/build', async () => {
    await indexBuild()
    expect(request).toHaveBeenCalledWith('POST', '/admin/index/build')
  })

  it('indexUpdate sends POST /admin/index/update with paths and max_depth', async () => {
    await indexUpdate(['/a', '/b'], 5)
    expect(request).toHaveBeenCalledWith('POST', '/admin/index/update', {
      body: { paths: ['/a', '/b'], max_depth: 5 },
    })
  })

  it('indexStop sends POST /admin/index/stop', async () => {
    await indexStop()
    expect(request).toHaveBeenCalledWith('POST', '/admin/index/stop')
  })

  it('indexClear sends POST /admin/index/clear', async () => {
    await indexClear()
    expect(request).toHaveBeenCalledWith('POST', '/admin/index/clear')
  })
})
