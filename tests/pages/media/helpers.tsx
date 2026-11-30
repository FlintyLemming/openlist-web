import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeAll, beforeEach, expect, vi } from 'vitest'
import type { FsGetData, Obj } from '~/api/types'
import { createResumeStore } from '~/lib/resume'
import { Viewer } from '~/pages/viewer/Viewer'
import { dir } from '~/state/files'
import { api, settings } from './mocks'

/** Shared set-up of the video / audio viewer tests (the test files that import this mock the modules with ./mocks). */
export const obj = (name: string, type = 0, is_dir = false): Obj => ({ name, size: 5, is_dir, modified: '', created: '', sign: 'sg', thumb: '', type })
export const typeOf = (name: string) => (/\.mp4$/.test(name) ? 2 : /\.mp3$/.test(name) ? 3 : /\.jpg$/.test(name) ? 5 : 0)
export const SUBS = [obj('ep.chs.srt'), obj('ep.eng.ass'), obj('ep.nfo')]
export const got = (name: string): FsGetData => ({
  ...obj(name, typeOf(name)), raw_url: `http://h/p/a/${encodeURIComponent(name)}?sign=sg`, readme: '', header: '', provider: 'Local',
  related: name === 'ep.mp4' ? SUBS : null,
})
export const DURL = `${location.origin}/d/a/ep.mp4?sign=sg`
export const GBK_SRT = Uint8Array.from([...new TextEncoder().encode('1\n00:00:01,000 --> 00:00:02,000\n'), 0xc4, 0xe3, 0xba, 0xc3, 0x0a]) // 你好
export const ASS = '[Events]\nFormat: Start, End, Text\nDialogue: 0:00:03.00,0:00:04.00,Eng'

export async function listing(objs: Obj[]) {
  api.fsList.mockResolvedValue({ code: 200, message: '', data: { content: objs, total: objs.length, readme: '', header: '', write: true, provider: 'Local' } })
  await dir.open('/a', { refresh: true })
}

export function show(path: string, o: { follow?: boolean } = {}) {
  const [p, setP] = createSignal(path)
  const onSwitch = vi.fn((to: string) => o.follow && setP(to))
  const onClose = vi.fn()
  render(() => <Viewer path={p()} writable={false} onSwitch={onSwitch} onClose={onClose} />)
  return { onSwitch, onClose, setPath: setP, root: () => screen.getByRole('dialog') }
}

/** A media element the way a browser reports it: a duration, a settable position, and an error when asked. */
export function prep(el: HTMLMediaElement, duration = 3000) {
  let pos = 0
  Object.defineProperty(el, 'duration', { configurable: true, get: () => duration })
  Object.defineProperty(el, 'currentTime', { configurable: true, get: () => pos, set: (v: number) => void (pos = v) })
  return {
    at: (s: number) => void (pos = s),
    ready: () => fireEvent(el, new Event('loadedmetadata')),
    fail: (code: number) => {
      Object.defineProperty(el, 'error', { configurable: true, value: { code } })
      fireEvent(el, new Event('error'))
    },
  }
}
export const video = async () => (await waitFor(() => { const v = document.querySelector('video'); expect(v).toBeTruthy(); return v })) as HTMLVideoElement
export const audio = async () => (await waitFor(() => { const v = document.querySelector('audio'); expect(v).toBeTruthy(); return v })) as HTMLAudioElement
export const readBlob = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsText(b) })
export const resume = () => createResumeStore(localStorage)

export const spies = {} as { play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; load: ReturnType<typeof vi.fn> }
export const blobs: Blob[] = []
export const revoked: string[] = []

// The first import of a lazy view transforms it and its helpers (subtitles, players): do that before any test waits for it.
beforeAll(async () => {
  await Promise.all([import('~/pages/viewer/VideoView'), import('~/pages/viewer/AudioView')])
}, 60_000)
beforeEach(async () => {
  settings.map = {}
  localStorage.clear()
  blobs.length = revoked.length = 0
  vi.clearAllMocks()
  spies.play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined) as never
  spies.pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {}) as never
  spies.load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {}) as never
  URL.createObjectURL = vi.fn((b: Blob) => (blobs.push(b), `blob:t${blobs.length}`))
  URL.revokeObjectURL = vi.fn((u: string) => void revoked.push(u))
  api.fsGet.mockImplementation(async (p: string) => ({ code: 200, message: '', data: got(p.slice(p.lastIndexOf('/') + 1)) }))
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const body = String(u).includes('.chs.srt') ? GBK_SRT : new TextEncoder().encode(ASS)
    return { ok: true, arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) }
  }))
  await listing([obj('ep.mp4', 2), obj('ep2.mp4', 2)])
})
afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
