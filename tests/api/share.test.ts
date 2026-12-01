import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
vi.mock('~/api/http', () => ({
  request: (...a: unknown[]) => request(...a),
}))

import { shareCreate } from '~/api/share'

beforeEach(() => {
  request.mockReset()
  request.mockResolvedValue({ code: 200, message: 'success', data: null })
})

describe('share api', () => {
  it('posts to /share/create without an id key when none is given', async () => {
    await shareCreate({ files: ['/a'], expires: null, pwd: '', max_accessed: 0, remark: '' })
    expect(request).toHaveBeenCalledWith('POST', '/share/create', {
      body: { files: ['/a'], expires: null, pwd: '', max_accessed: 0, remark: '' },
    })
    const sent = (request.mock.calls[0]![2] as { body: Record<string, unknown> }).body
    expect('id' in sent).toBe(false)
  })

  it('omits id when it is empty or undefined', async () => {
    await shareCreate({ files: ['/a'], expires: null, pwd: '', max_accessed: 0, remark: '', id: '' })
    await shareCreate({ files: ['/a'], expires: null, pwd: '', max_accessed: 0, remark: '', id: undefined })
    for (const call of request.mock.calls) {
      expect('id' in (call[2] as { body: Record<string, unknown> }).body).toBe(false)
    }
  })

  it('includes custom id when provided', async () => {
    await shareCreate({
      files: ['/a/b'],
      expires: '2026-12-08T00:00:00.000Z',
      pwd: 'abc12',
      max_accessed: 3,
      remark: 'p2',
      id: 'p2-自定义',
    })
    expect(request).toHaveBeenCalledWith('POST', '/share/create', {
      body: {
        files: ['/a/b'],
        expires: '2026-12-08T00:00:00.000Z',
        pwd: 'abc12',
        max_accessed: 3,
        remark: 'p2',
        id: 'p2-自定义',
      },
    })
  })
})
