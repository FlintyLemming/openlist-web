import { createRoot, createSignal } from 'solid-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Resp } from '~/api/http'
import type { FsGetData, Obj } from '~/api/types'
import { createFileLocation } from '~/pages/files/location'
import type { DirData } from '~/state/files'
import { initRouter } from '~/state/router'

const obj = (name: string, is_dir = false): Obj => ({ name, size: 1, is_dir, modified: '', created: '', sign: '', thumb: '', type: 0 })
const got = (name: string, is_dir = false): Resp<FsGetData> => ({
  code: 200, message: 'success', data: { ...obj(name, is_dir), raw_url: '', readme: '', header: '', provider: 'Local', related: null },
})
const fail = (code: number, message: string): Resp<FsGetData> => ({ code, message, data: null as never })
const tick = () => new Promise((r) => setTimeout(r, 0))

let dispose: (() => void) | undefined
afterEach(() => dispose?.())

function setup(at: string, answers: Resp<FsGetData>[]) {
  history.replaceState(null, '', at)
  initRouter('/')
  const [listing] = createSignal<DirData | null>(null)
  const get = vi.fn(async () => answers.shift()!)
  const fl = createRoot((d) => {
    dispose = d
    return createFileLocation({ listing, get, password: () => '', setPassword: () => {} })
  })
  return { fl, get }
}

describe('a direct link whose first look-up fails (F37)', () => {
  it('a network failure leaves the address unresolved with the error; 重试 asks again and opens the file', async () => {
    const { fl, get } = setup('/a/x.txt', [fail(0, '无法连接到服务器'), got('x.txt')])
    await tick()
    expect(fl.place()).toEqual({ folder: null, file: null, error: '无法连接到服务器' }) // never the file path as a folder
    fl.retry()
    expect(fl.place().error).toBeUndefined() // asking again
    await tick()
    expect(get).toHaveBeenCalledTimes(2)
    expect(fl.place()).toMatchObject({ folder: '/a', file: '/a/x.txt' })
  })

  it('so does a server error', async () => {
    const { fl } = setup('/a/x.txt', [fail(502, 'HTTP 502'), got('x.txt')])
    await tick()
    expect(fl.place()).toEqual({ folder: null, file: null, error: 'HTTP 502' })
    fl.retry()
    await tick()
    expect(fl.place()).toMatchObject({ folder: '/a', file: '/a/x.txt' })
  })

  it('a refused password still goes to the folder, which asks for it', async () => {
    const { fl } = setup('/a/locked', [fail(403, 'password is incorrect or you have no permission'), fail(200, '')])
    await tick()
    expect(fl.place()).toEqual({ folder: '/a/locked', file: null })
  })
})
