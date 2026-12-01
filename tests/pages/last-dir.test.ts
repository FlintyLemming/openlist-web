import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const who = vi.hoisted(() => ({ now: '1\nadmin\n/' }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  account: () => who.now,
}))

import { readLastDir, writeLastDir } from '~/pages/transfer/lastDir'

beforeEach(() => {
  localStorage.clear()
  who.now = '1\nadmin\n/'
})

afterEach(() => {
  localStorage.clear()
})

describe('lastDir', () => {
  it('scopes the saved offline folder to the signed-in account', () => {
    writeLastDir('/下载')
    expect(readLastDir()).toBe('/下载')

    who.now = '3\ntester\n/home'
    expect(readLastDir()).toBeNull()

    who.now = ''
    expect(readLastDir()).toBeNull()
    writeLastDir('/ignored')
    expect(localStorage.getItem('olw.offlineDir')).not.toContain('/ignored')

    who.now = '1\nadmin\n/'
    localStorage.setItem('olw.offlineDir', '{bad json')
    expect(readLastDir()).toBeNull()
  })
})
