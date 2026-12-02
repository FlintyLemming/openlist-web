import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
vi.mock('~/api/http', () => ({
  request: (...a: unknown[]) => request(...a),
}))

import {
  metaCreate,
  metaDelete,
  metaGet,
  metaList,
  metaUpdate,
  normalizeMeta,
  type Meta,
} from '~/api/meta'

const sampleMeta = (over: Partial<Meta> = {}): Meta => ({
  id: 5,
  path: '/local/secret',
  read_users: [1, 3],
  read_users_sub: true,
  write_users: [1],
  write_users_sub: false,
  password: 'pw1',
  p_sub: true,
  write: true,
  w_sub: false,
  hide: '^\\.tmp$',
  h_sub: true,
  readme: '# Hello',
  r_sub: false,
  header: 'Top notice',
  header_sub: true,
  ...over,
})

beforeEach(() => {
  request.mockReset().mockResolvedValue({ code: 200, message: 'success', data: null })
})

describe('meta api', () => {
  it('normalizeMeta coerces null/undefined read_users and write_users to empty arrays', () => {
    const raw = {
      ...sampleMeta(),
      read_users: null,
      write_users: undefined,
    } as unknown as Meta
    const out = normalizeMeta(raw)
    expect(out.read_users).toEqual([])
    expect(out.write_users).toEqual([])
    expect(out.path).toBe('/local/secret')
    expect(out.password).toBe('pw1')
  })

  it('metaList fetches GET /admin/meta/list and normalizes null read_users/write_users to []', async () => {
    request.mockResolvedValueOnce({
      code: 200,
      message: 'success',
      data: {
        content: [
          { ...sampleMeta({ id: 1 }), read_users: null, write_users: null },
          { ...sampleMeta({ id: 2, read_users: [3], write_users: [1] }) },
        ],
        total: 2,
      },
    })

    const r = await metaList()
    expect(request).toHaveBeenCalledWith('GET', '/admin/meta/list')
    expect(r.code).toBe(200)
    expect(r.data?.total).toBe(2)
    expect(r.data?.content[0]!.read_users).toEqual([])
    expect(r.data?.content[0]!.write_users).toEqual([])
    expect(r.data?.content[1]!.read_users).toEqual([3])
    expect(r.data?.content[1]!.write_users).toEqual([1])
  })

  it('metaList normalizes null content to an empty list', async () => {
    request.mockResolvedValueOnce({
      code: 200,
      message: 'success',
      data: { content: null, total: 0 },
    })

    const r = await metaList()
    expect(r.data).toEqual({ content: [], total: 0 })
  })

  it('metaGet sends GET /admin/meta/get with query id and normalizes null user arrays', async () => {
    request.mockResolvedValueOnce({
      code: 200,
      message: 'success',
      data: { ...sampleMeta({ id: 7 }), read_users: null, write_users: null },
    })

    const r = await metaGet(7)
    expect(request).toHaveBeenCalledWith('GET', '/admin/meta/get', { query: { id: 7 } })
    expect(r.data?.read_users).toEqual([])
    expect(r.data?.write_users).toEqual([])
  })

  it('metaCreate and metaUpdate send POST with complete 16-field Meta body', async () => {
    const createBody = sampleMeta({ id: 0 })
    const updateBody = sampleMeta({ id: 5 })

    await metaCreate(createBody)
    expect(request).toHaveBeenNthCalledWith(1, 'POST', '/admin/meta/create', { body: createBody })
    expect(Object.keys(createBody)).toHaveLength(16)

    await metaUpdate(updateBody)
    expect(request).toHaveBeenNthCalledWith(2, 'POST', '/admin/meta/update', { body: updateBody })
    expect(Object.keys(updateBody)).toHaveLength(16)
  })

  it('metaDelete sends POST /admin/meta/delete with query id and no body', async () => {
    await metaDelete(5)
    expect(request).toHaveBeenCalledWith('POST', '/admin/meta/delete', { query: { id: 5 } })
  })
})
