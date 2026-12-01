import { cleanup, render } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '~/api/types'

const mockState = vi.hoisted(() => ({
  taskList: vi.fn(),
  me: { id: 2, username: 'guest', base_path: '/', role: 1, permission: 0, disabled: false } as User | null,
}))

vi.mock('~/api/task', async (orig) => ({
  ...(await orig<object>()),
  taskList: (...a: unknown[]) => mockState.taskList(...a),
}))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => mockState.me,
  isGuest: () => mockState.me?.role === 1,
  isAdmin: () => mockState.me?.role === 2,
  account: () => (mockState.me ? `${mockState.me.id}\n${mockState.me.username}\n${mockState.me.base_path}` : ''),
  relogin: () => false,
}))
vi.mock('~/pages/login/LoginPage', () => ({ LoginPage: () => <div>login</div> }))
const transferRender = vi.fn()
vi.mock('~/pages/transfer/TransferPage', () => ({
  default: (p: { sub: string }) => {
    transferRender(p.sub)
    return <div>transfer</div>
  },
}))

import { App } from '~/App'
import { setBootInfo } from '~/shell/bootstate'
import { initRouter, route } from '~/state/router'

beforeEach(() => {
  mockState.taskList.mockReset().mockResolvedValue({ code: 200, message: 'success', data: [] })
  transferRender.mockReset()
  mockState.me = { id: 2, username: 'guest', base_path: '/', role: 1, permission: 0, disabled: false }
  setBootInfo({ initialized: true, meStatus: 'ok' })
  history.replaceState(null, '', '/@transfer')
  initRouter('/')
})

afterEach(() => {
  cleanup()
  history.replaceState(null, '', '/')
  initRouter('/')
})

describe('App transfer route guard', () => {
  it('never mounts TransferPage or requests tasks when a guest visits /@transfer', async () => {
    // First visit /@transfer as admin so lazy() caches TransferPage in memory,
    // then switch to guest and navigate to /@transfer again.
    mockState.me = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false }
    const r1 = render(() => <App />)
    await new Promise((r) => setTimeout(r, 20))
    expect(transferRender).toHaveBeenCalledTimes(1)
    r1.unmount()

    transferRender.mockReset()
    mockState.taskList.mockReset()
    mockState.me = { id: 2, username: 'guest', base_path: '/', role: 1, permission: 0, disabled: false }
    history.replaceState(null, '', '/@transfer')
    initRouter('/')
    render(() => <App />)
    await new Promise((r) => setTimeout(r, 20))
    expect(route().name).toBe('login')
    expect(transferRender).not.toHaveBeenCalled()
    expect(mockState.taskList).not.toHaveBeenCalled()
  })
})
