import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
vi.mock('~/api/http', () => ({
  request: (...a: unknown[]) => request(...a),
}))

import { shareCreate, shareDelete, shareDisable, shareEnable, shareGet, shareList, shareUpdate } from '~/api/share'
import { userList } from '~/api/user'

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

  it('omits all optional create fields when empty/undefined/false', async () => {
    await shareCreate({
      files: ['/a'],
      expires: null,
      pwd: '',
      max_accessed: 0,
      remark: '',
      id: '',
      creator: '',
      disabled: false,
      readme: '',
      header: '',
      order_by: '',
      order_direction: '',
      extract_folder: '',
    })
    const body = (request.mock.calls[0]![2] as { body: Record<string, unknown> }).body
    expect(Object.keys(body).sort()).toEqual(['expires', 'files', 'max_accessed', 'pwd', 'remark'])
  })

  it('passes through non-empty optional create fields and disabled: true', async () => {
    await shareCreate({
      files: ['/a'],
      expires: null,
      pwd: '',
      max_accessed: 0,
      remark: '',
      creator: 'tester',
      disabled: true,
      readme: '# hi',
      header: 'top',
      order_by: 'name',
      order_direction: 'asc',
      extract_folder: 'front',
    })
    expect(request).toHaveBeenCalledWith('POST', '/share/create', {
      body: {
        files: ['/a'],
        expires: null,
        pwd: '',
        max_accessed: 0,
        remark: '',
        creator: 'tester',
        disabled: true,
        readme: '# hi',
        header: 'top',
        order_by: 'name',
        order_direction: 'asc',
        extract_folder: 'front',
      },
    })
  })

  it('lists and gets shares', async () => {
    await shareList()
    expect(request).toHaveBeenCalledWith('GET', '/share/list')

    await shareGet('s1')
    expect(request).toHaveBeenCalledWith('GET', '/share/get', { query: { id: 's1' } })
  })

  it('updates share preserving all fields and omits empty new_id', async () => {
    const base = {
      id: 's1',
      expires: '2026-12-31T00:00:00Z',
      pwd: '123',
      accessed: 4,
      max_accessed: 10,
      disabled: false,
      remark: 'r',
      readme: '# rm',
      header: 'hd',
      order_by: 'name',
      order_direction: 'desc',
      extract_folder: 'front',
      files: ['/a'],
      creator: 'admin',
    }
    await shareUpdate({ ...base, new_id: '' })
    const sent1 = (request.mock.calls[0]![2] as { body: Record<string, unknown> }).body
    expect(request).toHaveBeenNthCalledWith(1, 'POST', '/share/update', { body: base })
    expect('new_id' in sent1).toBe(false)

    await shareUpdate({ ...base, new_id: 's2' })
    expect(request).toHaveBeenNthCalledWith(2, 'POST', '/share/update', {
      body: { ...base, new_id: 's2' },
    })
  })

  it('uses POST with query { id } and no body for enable, disable, and delete', async () => {
    await shareEnable('s1')
    await shareDisable('s2')
    await shareDelete('s3')
    expect(request).toHaveBeenNthCalledWith(1, 'POST', '/share/enable', { query: { id: 's1' } })
    expect(request).toHaveBeenNthCalledWith(2, 'POST', '/share/disable', { query: { id: 's2' } })
    expect(request).toHaveBeenNthCalledWith(3, 'POST', '/share/delete', { query: { id: 's3' } })
  })

  it('fetches full user list via GET /admin/user/list', async () => {
    await userList()
    expect(request).toHaveBeenCalledWith('GET', '/admin/user/list')
  })
})
