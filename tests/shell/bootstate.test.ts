import { afterEach, describe, expect, it, vi } from 'vitest'
import { bootInfo, signOut } from '~/shell/bootstate'
import { me, setToken, token } from '~/state/session'

const ok = (data: unknown) => ({ code: 200, message: 'success', data })
function mockApi(meResp: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const u = String(url)
      const body = u.includes('/public/settings') ? ok({ site_title: 'X' })
        : u.includes('/public/init_status') ? ok({ initialized: true })
        : u.includes('/auth/logout') ? ok(null)
        : meResp
      return new Response(JSON.stringify(body))
    }),
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('signOut', () => {
  it('lands on the guest user when guest access is enabled', async () => {
    setToken('tok')
    mockApi(ok({ id: 2, username: 'guest', role: 1, permission: 0, base_path: '/', disabled: false }))
    await signOut()
    expect(token()).toBe('')
    expect(me()?.username).toBe('guest')
    expect(bootInfo().meStatus).toBe('ok')
  })

  it('reports unauthorized when guest access is disabled', async () => {
    setToken('tok')
    mockApi({ code: 401, message: 'guest user is disabled, login please', data: null })
    await signOut()
    expect(me()).toBeNull()
    expect(bootInfo().meStatus).toBe('unauthorized')
  })
})
