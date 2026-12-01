import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
vi.mock('~/api/http', () => ({
  request: (...a: unknown[]) => request(...a),
}))

import { settingList, setTool } from '~/api/admin'

beforeEach(() => {
  request.mockReset().mockResolvedValue({ code: 200, message: 'success', data: null })
})

describe('admin api', () => {
  it('settingList queries /admin/setting/list with group', async () => {
    await settingList(5)
    expect(request).toHaveBeenCalledWith('GET', '/admin/setting/list', { query: { group: 5 } })
  })

  it('setTool posts body to /admin/setting/<endpoint>', async () => {
    await setTool('set_qbit', { url: 'u', seedtime: '0' })
    expect(request).toHaveBeenCalledWith('POST', '/admin/setting/set_qbit', { body: { url: 'u', seedtime: '0' } })
  })
})
