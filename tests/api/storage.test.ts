import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
vi.mock('~/api/http', () => ({
  request: (...a: unknown[]) => request(...a),
}))

import {
  driverInfo,
  driverNames,
  storageCreate,
  storageDelete,
  storageDisable,
  storageEnable,
  storageGet,
  storageList,
  storageLoadAll,
  storageUpdate,
  type Storage,
} from '~/api/storage'

const sampleStorage = (over: Partial<Storage> = {}): Storage => ({
  id: 3,
  mount_path: '/local',
  order: 0,
  driver: 'Local',
  cache_expiration: 30,
  custom_cache_policies: '',
  status: 'work',
  addition: '{"root_folder_path":"/data"}',
  remark: 'seed',
  modified: '2026-12-01T10:00:00Z',
  disabled: false,
  disable_index: false,
  enable_sign: false,
  seed_policy: 'inherit',
  order_by: '',
  order_direction: '',
  extract_folder: '',
  web_proxy: false,
  webdav_policy: '302_redirect',
  proxy_range: false,
  down_proxy_url: '',
  disable_proxy_sign: false,
  ...over,
})

beforeEach(() => {
  request.mockReset().mockResolvedValue({ code: 200, message: 'success', data: null })
})

describe('storage & driver api', () => {
  it('storageList sends GET /admin/storage/list without per_page to fetch all', async () => {
    await storageList()
    expect(request).toHaveBeenCalledWith('GET', '/admin/storage/list')
  })

  it('storageGet sends GET /admin/storage/get with query id', async () => {
    await storageGet(3)
    expect(request).toHaveBeenCalledWith('GET', '/admin/storage/get', { query: { id: 3 } })
  })

  it('storageCreate sends POST /admin/storage/create without modified, leaving the input untouched', async () => {
    const s = sampleStorage({ id: 0 })
    await storageCreate(s)
    const expected: Partial<Storage> = { ...s }
    delete expected.modified
    expect(request).toHaveBeenCalledWith('POST', '/admin/storage/create', { body: expected })
    expect(s.modified).toBe('2026-12-01T10:00:00Z')
  })

  it('storageCreate strips an empty modified that the server would reject with 400', async () => {
    const s = sampleStorage({ id: 0, modified: '' })
    await storageCreate(s)
    const body = request.mock.calls[0]![2].body as Record<string, unknown>
    expect('modified' in body).toBe(false)
  })

  it('storageUpdate sends POST /admin/storage/update with full Storage body', async () => {
    const s = sampleStorage()
    await storageUpdate(s)
    expect(request).toHaveBeenCalledWith('POST', '/admin/storage/update', { body: s })
  })

  it('storageEnable, storageDisable, and storageDelete send POST with query id and no body', async () => {
    await storageEnable(3)
    expect(request).toHaveBeenNthCalledWith(1, 'POST', '/admin/storage/enable', { query: { id: 3 } })

    await storageDisable(3)
    expect(request).toHaveBeenNthCalledWith(2, 'POST', '/admin/storage/disable', { query: { id: 3 } })

    await storageDelete(3)
    expect(request).toHaveBeenNthCalledWith(3, 'POST', '/admin/storage/delete', { query: { id: 3 } })
  })

  it('storageLoadAll sends POST /admin/storage/load_all', async () => {
    await storageLoadAll()
    expect(request).toHaveBeenCalledWith('POST', '/admin/storage/load_all')
  })

  it('driverNames and driverInfo hit /admin/driver/names and /admin/driver/info?driver=', async () => {
    await driverNames()
    expect(request).toHaveBeenNthCalledWith(1, 'GET', '/admin/driver/names')

    await driverInfo('Local')
    expect(request).toHaveBeenNthCalledWith(2, 'GET', '/admin/driver/info', { query: { driver: 'Local' } })
  })
})
