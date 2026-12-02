import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
vi.mock('~/api/http', () => ({
  request: (...a: unknown[]) => request(...a),
}))

import {
  settingDefault,
  settingDelete,
  settingGet,
  settingList,
  settingResetToken,
  settingSave,
  setTool,
  type SettingItem,
} from '~/api/admin'

beforeEach(() => {
  request.mockReset().mockResolvedValue({ code: 200, message: 'success', data: null })
})

describe('admin api', () => {
  it('settingList queries /admin/setting/list with group when provided', async () => {
    await settingList(5)
    expect(request).toHaveBeenCalledWith('GET', '/admin/setting/list', { query: { group: 5 } })
  })

  it('settingList omits group query when called without arguments', async () => {
    await settingList()
    expect(request).toHaveBeenCalledWith('GET', '/admin/setting/list')
  })

  it('settingGet queries /admin/setting/get with key', async () => {
    await settingGet('token')
    expect(request).toHaveBeenCalledWith('GET', '/admin/setting/get', { query: { key: 'token' } })
  })

  it('settingSave posts SettingItem array to /admin/setting/save', async () => {
    const items: SettingItem[] = [
      { key: 'site_title', value: 'MySite', help: '', type: 'string', options: '', group: 1, flag: 0, index: 1 },
    ]
    await settingSave(items)
    expect(request).toHaveBeenCalledWith('POST', '/admin/setting/save', { body: items })
  })

  it('settingDelete posts to /admin/setting/delete with key in query', async () => {
    await settingDelete('old_k')
    expect(request).toHaveBeenCalledWith('POST', '/admin/setting/delete', { query: { key: 'old_k' } })
  })

  it('settingDefault uses POST with group in query', async () => {
    await settingDefault(1)
    expect(request).toHaveBeenCalledWith('POST', '/admin/setting/default', { query: { group: 1 } })
    expect(request.mock.calls[0]?.[0]).toBe('POST')
  })

  it('settingResetToken posts to /admin/setting/reset_token', async () => {
    await settingResetToken()
    expect(request).toHaveBeenCalledWith('POST', '/admin/setting/reset_token')
  })

  it('setTool posts body to /admin/setting/<endpoint>', async () => {
    await setTool('set_qbit', { url: 'u', seedtime: '0' })
    expect(request).toHaveBeenCalledWith('POST', '/admin/setting/set_qbit', { body: { url: 'u', seedtime: '0' } })
  })
})
