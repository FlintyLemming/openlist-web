import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
vi.mock('~/api/http', () => ({
  request: (...a: unknown[]) => request(...a),
}))

import {
  userCancel2fa,
  userCreate,
  userDelCache,
  userDelete,
  userGet,
  userList,
  userSshKeyDelete,
  userSshKeyList,
  userUpdate,
  type UserSave,
} from '~/api/user'

beforeEach(() => {
  request.mockReset().mockResolvedValue({ code: 200, message: 'success', data: null })
})

describe('user admin api', () => {
  it('userList and userGet hit GET endpoints with expected query', async () => {
    await userList()
    expect(request).toHaveBeenCalledWith('GET', '/admin/user/list')

    await userGet(3)
    expect(request).toHaveBeenCalledWith('GET', '/admin/user/get', { query: { id: 3 } })
  })

  it('userCreate and userUpdate send JSON body with plaintext password', async () => {
    const payload: UserSave = {
      id: 0,
      username: 'alice',
      password: 'PlainPassword!123',
      base_path: '/docs',
      role: 0,
      permission: 0x4008,
      disabled: false,
      sso_id: '',
      allow_ldap: true,
    }
    await userCreate(payload)
    expect(request).toHaveBeenCalledWith('POST', '/admin/user/create', { body: payload })

    const updated: UserSave = { ...payload, id: 7, sso_id: 'sso-xyz', password: 'NewPlainPassword!456' }
    await userUpdate(updated)
    expect(request).toHaveBeenCalledWith('POST', '/admin/user/update', { body: updated })
  })

  it('userDelete and userCancel2fa send id as query param without body', async () => {
    await userDelete(3)
    expect(request).toHaveBeenCalledWith('POST', '/admin/user/delete', { query: { id: 3 } })
    expect('body' in (request.mock.calls[0]![2] as Record<string, unknown>)).toBe(false)

    request.mockClear()
    await userCancel2fa(3)
    expect(request).toHaveBeenCalledWith('POST', '/admin/user/cancel_2fa', { query: { id: 3 } })
    expect('body' in (request.mock.calls[0]![2] as Record<string, unknown>)).toBe(false)
  })

  it('userDelCache sends username as query param without body', async () => {
    await userDelCache('tester')
    expect(request).toHaveBeenCalledWith('POST', '/admin/user/del_cache', { query: { username: 'tester' } })
    expect('body' in (request.mock.calls[0]![2] as Record<string, unknown>)).toBe(false)
  })

  it('userSshKeyList uses uid query and userSshKeyDelete uses id query without body', async () => {
    await userSshKeyList(3)
    expect(request).toHaveBeenCalledWith('GET', '/admin/user/sshkey/list', { query: { uid: 3 } })

    request.mockClear()
    await userSshKeyDelete(9)
    expect(request).toHaveBeenCalledWith('POST', '/admin/user/sshkey/delete', { query: { id: 9 } })
    expect('body' in (request.mock.calls[0]![2] as Record<string, unknown>)).toBe(false)
  })
})
