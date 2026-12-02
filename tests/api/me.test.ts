import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
vi.mock('~/api/http', () => ({
  request: (...a: unknown[]) => request(...a),
}))

import {
  adminCancel2fa,
  authnBeginRegister,
  authnCredentials,
  authnDelete,
  authnFinishRegister,
  meUpdate,
  sshKeyAdd,
  sshKeyDelete,
  sshKeyList,
  twoFaGenerate,
  twoFaVerify,
} from '~/api/me'

beforeEach(() => {
  request.mockReset().mockResolvedValue({ code: 200, message: 'success', data: null })
})

describe('me api', () => {
  it('meUpdate sends plaintext password with username and sso_id to POST /me/update', async () => {
    await meUpdate({ username: 'alice', password: 'plain-password-123', sso_id: 'sso-abc' })
    expect(request).toHaveBeenCalledWith('POST', '/me/update', {
      body: { username: 'alice', password: 'plain-password-123', sso_id: 'sso-abc' },
    })
  })

  it('twoFaGenerate and twoFaVerify hit 2FA endpoints', async () => {
    await twoFaGenerate()
    expect(request).toHaveBeenCalledWith('POST', '/auth/2fa/generate')

    await twoFaVerify('123456', 'SECRET32')
    expect(request).toHaveBeenCalledWith('POST', '/auth/2fa/verify', {
      body: { code: '123456', secret: 'SECRET32' },
    })
  })

  it('adminCancel2fa sends id as query param to POST /admin/user/cancel_2fa without body', async () => {
    await adminCancel2fa(1)
    expect(request).toHaveBeenCalledWith('POST', '/admin/user/cancel_2fa', { query: { id: 1 } })
    const opts = request.mock.calls[0]![2] as Record<string, unknown>
    expect('body' in opts).toBe(false)
  })

  it('WebAuthn endpoints send expected methods, raw JSON body, headers, and delete body', async () => {
    await authnCredentials()
    expect(request).toHaveBeenCalledWith('GET', '/authn/getcredentials')

    await authnBeginRegister()
    expect(request).toHaveBeenCalledWith('GET', '/authn/webauthn_begin_registration')

    const raw = '{"id":"cred-1","type":"public-key"}'
    await authnFinishRegister('sess-token', raw)
    expect(request).toHaveBeenCalledWith('POST', '/authn/webauthn_finish_registration', {
      body: raw,
      headers: { Session: 'sess-token', 'Content-Type': 'application/json' },
    })

    await authnDelete('cred-1')
    expect(request).toHaveBeenCalledWith('POST', '/authn/delete_authn', { body: { id: 'cred-1' } })
  })

  it('SSH key endpoints use body for add and query param id without body for delete', async () => {
    await sshKeyList()
    expect(request).toHaveBeenCalledWith('GET', '/me/sshkey/list')

    await sshKeyAdd('laptop', 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA test@host')
    expect(request).toHaveBeenCalledWith('POST', '/me/sshkey/add', {
      body: { title: 'laptop', key: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA test@host' },
    })

    request.mockClear()
    await sshKeyDelete(7)
    expect(request).toHaveBeenCalledWith('POST', '/me/sshkey/delete', { query: { id: 7 } })
    const opts = request.mock.calls[0]![2] as Record<string, unknown>
    expect('body' in opts).toBe(false)
  })
})
