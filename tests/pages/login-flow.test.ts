// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { acceptSsoMessage, hashPassword, interpretLogin, redirectTarget, ssoButton } from '~/pages/login/flow'

afterEach(() => vi.unstubAllGlobals())

describe('login flow', () => {
  it('hashes the password like the backend expects', async () => {
    expect(await hashPassword('admin')).toBe('6fcb57cd10b2c11d765dcf16148d99130afd895082af83725ee8bb181b1d2b0f')
  })

  it('hashes without crypto.subtle (a plain-HTTP LAN address)', async () => {
    vi.stubGlobal('crypto', {})
    expect(await hashPassword('admin')).toBe('6fcb57cd10b2c11d765dcf16148d99130afd895082af83725ee8bb181b1d2b0f')
  })

  it('interprets login responses', () => {
    expect(interpretLogin({ code: 200, message: 'success', data: { token: 't' } })).toEqual({ kind: 'ok', token: 't' })
    expect(interpretLogin({ code: 402, message: 'Invalid 2FA code', data: null })).toEqual({ kind: 'need-otp' })
    expect(interpretLogin({ code: 429, message: 'too many', data: null })).toEqual({ kind: 'too-many' })
    expect(interpretLogin({ code: 401, message: 'invalid username or password', data: null })).toEqual({
      kind: 'error',
      message: 'invalid username or password',
    })
    expect(interpretLogin({ code: 200, message: 'success', data: null })).toEqual({ kind: 'error', message: 'success' })
  })

  it('accepts SSO messages only from the API origin with a token string', () => {
    expect(acceptSsoMessage({ origin: 'http://h', data: { token: 'x' } }, 'http://h')).toBe('x')
    expect(acceptSsoMessage({ origin: 'http://evil', data: { token: 'x' } }, 'http://h')).toBeNull()
    expect(acceptSsoMessage({ origin: 'http://h', data: 'nope' }, 'http://h')).toBeNull()
    expect(acceptSsoMessage({ origin: 'http://h', data: null }, 'http://h')).toBeNull()
    expect(acceptSsoMessage({ origin: 'http://h', data: { token: '' } }, 'http://h')).toBeNull()
    expect(acceptSsoMessage({ origin: 'http://h', data: { token: 5 } }, 'http://h')).toBeNull()
  })

  it('only redirects to same-site paths', () => {
    const q = (s: string) => new URLSearchParams(s)
    expect(redirectTarget(q('redirect=%2F%E5%BD%B1%E8%A7%86%3Fq%3D1'))).toBe('/影视?q=1')
    expect(redirectTarget(q('redirect=%2F%2Fevil.com'))).toBe('/')
    expect(redirectTarget(q('redirect=https%3A%2F%2Fevil.com'))).toBe('/')
    expect(redirectTarget(q('redirect=%2F%5Cevil.com'))).toBe('/')
    expect(redirectTarget(q(''))).toBe('/')
  })

  it('maps Feishu to its dedicated SSO label', () => {
    expect(ssoButton('Feishu')).toEqual({ icon: 'login', label: 'login.sso_feishu' })
  })
})
