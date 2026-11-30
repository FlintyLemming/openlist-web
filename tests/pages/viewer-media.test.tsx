import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData, Obj } from '~/api/types'

const api = vi.hoisted(() => ({ fsGet: vi.fn(), fsList: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
const settings = vi.hoisted(() => ({ map: {} as Record<string, string> }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  setting: (k: string) => settings.map[k] ?? '',
  settingBool: (k: string) => ['true', '1'].includes(settings.map[k] ?? ''),
  me: () => ({ base_path: '/' }),
  token: () => 'tok',
}))
const toasts = vi.hoisted(() => ({ error: vi.fn(), info: vi.fn(), success: vi.fn() }))
vi.mock('~/ui/Toast', async (orig) => ({ ...(await orig<object>()), toast: toasts }))

import { createResumeStore } from '~/lib/resume'
import { Viewer } from '~/pages/viewer/Viewer'
import { dir } from '~/state/files'

const obj = (name: string, type = 0, is_dir = false): Obj => ({ name, size: 5, is_dir, modified: '', created: '', sign: 'sg', thumb: '', type })
const typeOf = (name: string) => (/\.mp4$/.test(name) ? 2 : /\.mp3$/.test(name) ? 3 : /\.jpg$/.test(name) ? 5 : 0)
const SUBS = [obj('ep.chs.srt'), obj('ep.eng.ass'), obj('ep.nfo')]
const got = (name: string): FsGetData => ({
  ...obj(name, typeOf(name)), raw_url: `http://h/p/a/${encodeURIComponent(name)}?sign=sg`, readme: '', header: '', provider: 'Local',
  related: name === 'ep.mp4' ? SUBS : null,
})
const DURL = `${location.origin}/d/a/ep.mp4?sign=sg`
const GBK_SRT = Uint8Array.from([...new TextEncoder().encode('1\n00:00:01,000 --> 00:00:02,000\n'), 0xc4, 0xe3, 0xba, 0xc3, 0x0a]) // 你好
const ASS = '[Events]\nFormat: Start, End, Text\nDialogue: 0:00:03.00,0:00:04.00,Eng'

async function listing(objs: Obj[]) {
  api.fsList.mockResolvedValue({ code: 200, message: '', data: { content: objs, total: objs.length, readme: '', header: '', write: true, provider: 'Local' } })
  await dir.open('/a', { refresh: true })
}

function show(path: string, o: { follow?: boolean } = {}) {
  const [p, setP] = createSignal(path)
  const onSwitch = vi.fn((to: string) => o.follow && setP(to))
  const onClose = vi.fn()
  render(() => <Viewer path={p()} writable={false} onSwitch={onSwitch} onClose={onClose} />)
  return { onSwitch, onClose, root: () => screen.getByRole('dialog') }
}

/** A media element the way a browser reports it: a duration, a settable position, and an error when asked. */
function prep(el: HTMLMediaElement, duration = 3000) {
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
const video = async () => (await waitFor(() => { const v = document.querySelector('video'); expect(v).toBeTruthy(); return v })) as HTMLVideoElement
const audio = async () => (await waitFor(() => { const v = document.querySelector('audio'); expect(v).toBeTruthy(); return v })) as HTMLAudioElement
const readBlob = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsText(b) })
const resume = () => createResumeStore(localStorage)

const spies = {} as { play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; load: ReturnType<typeof vi.fn> }
const blobs: Blob[] = []
const revoked: string[] = []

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

describe('VideoView', () => {
  it('plays the storage link in a native player; the media placeholder is gone', async () => {
    show('/a/ep.mp4')
    const v = await video()
    expect(v.hasAttribute('controls')).toBe(true)
    expect(v.getAttribute('preload')).toBe('metadata')
    expect(v.getAttribute('src')).toBe('http://h/p/a/ep.mp4?sign=sg')
    expect(screen.queryByText('视频和音频播放将在后续版本提供')).toBeNull()
  })

  it('starts by itself only when video_autoplay says so; a refused autoplay stays quietly paused', async () => {
    show('/a/ep.mp4')
    prep(await video()).ready()
    expect(spies.play).not.toHaveBeenCalled()
    cleanup()
    settings.map.video_autoplay = 'true'
    spies.play.mockRejectedValue(new DOMException('blocked', 'NotAllowedError'))
    show('/a/ep.mp4')
    const v = await video()
    prep(v).ready()
    expect(spies.play).toHaveBeenCalledTimes(1)
    await Promise.resolve()
    expect(v.muted).toBe(false) // no silent fallback: the controls are there to press play
  })

  it('always has the other-players menu, with the players of this platform and a link in the documented format', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 })
    show('/a/ep.mp4')
    const v = await video()
    const clicked: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clicked.push(this.href) })
    fireEvent.click(screen.getByRole('button', { name: '用其他播放器打开' }))
    const items = (await screen.findAllByRole('menuitem')).map((x) => x.textContent)
    expect(items).toContain('IINA')
    expect(items).not.toContain('PotPlayer')
    fireEvent.click(screen.getByRole('menuitem', { name: 'IINA' }))
    expect(clicked).toEqual([`iina://weblink?url=${encodeURIComponent(DURL)}`])
    expect(spies.pause).toHaveBeenCalled() // not two players at once
    expect(v.isConnected).toBe(true) // it is still a working player
  })

  it('error 3 / 4 turns the player into a panel with the players, copy link and download; other errors do not', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 })
    show('/a/ep.mp4')
    const v = await video()
    const p = prep(v)
    p.fail(2)
    expect(screen.queryByText('浏览器无法播放这个格式')).toBeNull()
    p.fail(4)
    expect(await screen.findByText('浏览器无法播放这个格式')).toBeTruthy()
    expect(document.querySelector('video')).toBeNull()
    expect(spies.pause).toHaveBeenCalled()
    expect(v.getAttribute('src')).toBeNull() // the download of the media stops
    const iina = screen.getByRole('link', { name: 'IINA' }) as HTMLAnchorElement
    expect(iina.getAttribute('href')).toBe(`iina://weblink?url=${encodeURIComponent(DURL)}`)
    expect(screen.queryByRole('link', { name: 'PotPlayer' })).toBeNull()
    expect(screen.getByRole('link', { name: 'iPlay' }).getAttribute('href')).toBe(`iplay://play/any?type=url&url=${btoa(DURL)}`)
    expect(screen.getAllByRole('button', { name: '复制直链' }).length).toBeGreaterThan(1)
    expect(screen.getAllByRole('button', { name: '下载' }).length).toBeGreaterThan(1)
    expect(screen.getByRole('button', { name: '用其他播放器打开' })).toBeTruthy() // still in the bar
  })

  it('error 3 is the same panel (decode failure)', async () => {
    show('/a/ep.mp4')
    prep(await video()).fail(3)
    expect(await screen.findByText('浏览器无法播放这个格式')).toBeTruthy()
  })

  it('jumps to the saved position and says so; 从头播放 starts over', async () => {
    resume().set('/a/ep.mp4', 723, 3000)
    show('/a/ep.mp4')
    const v = await video()
    const p = prep(v)
    expect(screen.queryByText(/已从/)).toBeNull()
    p.ready()
    expect(v.currentTime).toBe(723)
    expect(screen.getByText('已从 12:03 继续')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '从头播放' }))
    expect(v.currentTime).toBe(0)
    expect(screen.queryByText(/已从/)).toBeNull()
  })

  it('does not jump without a usable record, or past 95 % of the file it finds now', async () => {
    show('/a/ep.mp4')
    const v = await video()
    prep(v).ready()
    expect(v.currentTime).toBe(0)
    expect(screen.queryByText(/已从/)).toBeNull()
    cleanup()
    resume().set('/a/ep.mp4', 20, 3000) // saved against a long file; this one is 21 s
    show('/a/ep.mp4')
    const w = await video()
    prep(w, 21).ready()
    expect(w.currentTime).toBe(0)
    expect(screen.queryByText(/已从/)).toBeNull()
  })

  it('saves the position every 5 s while playing and on pause, and stops the timer when paused', async () => {
    show('/a/ep.mp4')
    const v = await video()
    const p = prep(v)
    p.ready()
    vi.useFakeTimers()
    fireEvent(v, new Event('play'))
    p.at(30)
    vi.advanceTimersByTime(4999)
    expect(resume().get('/a/ep.mp4')).toBeNull()
    vi.advanceTimersByTime(1)
    expect(resume().get('/a/ep.mp4')).toBe(30)
    p.at(41)
    fireEvent(v, new Event('pause'))
    expect(resume().get('/a/ep.mp4')).toBe(41)
    p.at(50)
    vi.advanceTimersByTime(20000)
    expect(resume().get('/a/ep.mp4')).toBe(41) // paused: no timer
    expect(vi.getTimerCount()).toBe(0)
  })

  it('saves on close, forgets a finished video, and never saves before it has loaded', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem')
    show('/a/ep.mp4')
    const v = await video()
    const p = prep(v)
    cleanup() // closed before loadedmetadata
    expect(set).not.toHaveBeenCalledWith('olw.resume', expect.anything())
    show('/a/ep.mp4')
    const w = await video()
    const q = prep(w)
    q.ready()
    q.at(77)
    cleanup()
    expect(resume().get('/a/ep.mp4')).toBe(77)
    expect(p).toBeTruthy()
    show('/a/ep.mp4')
    const x = await video()
    const r = prep(x)
    r.ready()
    r.at(3000)
    fireEvent(x, new Event('ended'))
    expect(resume().get('/a/ep.mp4')).toBeNull()
  })

  it('saves when the page is reloaded or closed under the player, and stops listening afterwards', async () => {
    show('/a/ep.mp4')
    const v = await video()
    const p = prep(v)
    p.ready()
    p.at(33)
    window.dispatchEvent(new Event('pagehide'))
    expect(resume().get('/a/ep.mp4')).toBe(33)
    cleanup()
    p.at(44)
    window.dispatchEvent(new Event('pagehide'))
    expect(resume().get('/a/ep.mp4')).toBe(33) // the closed view is no longer listening
  })

  it('unloads the media and stops its timer when the viewer closes or switches', async () => {
    show('/a/ep.mp4')
    const v = await video()
    const p = prep(v)
    p.ready()
    vi.useFakeTimers()
    fireEvent(v, new Event('play'))
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    cleanup()
    expect(vi.getTimerCount()).toBe(0)
    expect(spies.pause).toHaveBeenCalled()
    expect(v.getAttribute('src')).toBeNull()
    expect(spies.load).toHaveBeenCalled()
  })

  describe('subtitles', () => {
    const track = () => document.querySelector('track') as HTMLTrackElement | null
    const pick = () => screen.getByRole('combobox') as HTMLSelectElement

    it('shows the Chinese one by default, read through /p with the token and decoded as GB18030', async () => {
      show('/a/ep.mp4')
      await video()
      await waitFor(() => expect(track()?.getAttribute('src')).toBe('blob:t1'))
      expect(track()!.hasAttribute('default')).toBe(true)
      const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls.find((c) => String(c[0]).includes('ep.chs.srt'))!
      expect(String(url)).toBe(`${location.origin}/p/a/ep.chs.srt?sign=sg`)
      expect((init as RequestInit).headers).toEqual({ Authorization: 'tok' })
      expect((fetch as ReturnType<typeof vi.fn>).mock.calls.some((c) => String(c[0]).includes('/d/'))).toBe(false)
      expect(await readBlob(blobs[0]!)).toBe('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n你好\n')
      expect(blobs[0]!.type).toBe('text/vtt')
      expect([...pick().options].map((o) => o.text)).toEqual(['字幕：关闭', '字幕：chs.srt', '字幕：eng.ass'])
      expect(pick().value).toBe('ep.chs.srt')
    })

    it('switches, turns off, and revokes every blob URL it made', async () => {
      show('/a/ep.mp4')
      await video()
      await waitFor(() => expect(track()?.getAttribute('src')).toBe('blob:t1'))
      fireEvent.change(pick(), { target: { value: 'ep.eng.ass' } })
      await waitFor(() => expect(track()?.getAttribute('src')).toBe('blob:t2'))
      expect(revoked).toEqual(['blob:t1'])
      expect(await readBlob(blobs[1]!)).toBe('WEBVTT\n\n00:00:03.000 --> 00:00:04.000\nEng\n')
      fireEvent.change(pick(), { target: { value: '' } })
      await waitFor(() => expect(track()).toBeNull())
      expect(revoked).toEqual(['blob:t1', 'blob:t2'])
      fireEvent.change(pick(), { target: { value: 'ep.chs.srt' } })
      await waitFor(() => expect(track()?.getAttribute('src')).toBe('blob:t3'))
      cleanup()
      expect(revoked).toEqual(['blob:t1', 'blob:t2', 'blob:t3'])
    })

    it('a subtitle that arrives after the viewer closed leaves no blob URL behind', async () => {
      let release!: () => void
      vi.stubGlobal('fetch', vi.fn(() => new Promise((res) => (release = () => res({ ok: true, arrayBuffer: async () => GBK_SRT.buffer })))))
      show('/a/ep.mp4')
      await video()
      await waitFor(() => expect(release).toBeTypeOf('function'))
      cleanup()
      release()
      await new Promise((r) => setTimeout(r, 10))
      expect(blobs.length).toBe(0)
    })

    it('says so when a subtitle cannot be read, and keeps playing', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 403 })))
      show('/a/ep.mp4')
      await video()
      await waitFor(() => expect(toasts.error).toHaveBeenCalledWith('无法加载字幕'))
      expect(track()).toBeNull()
      expect(document.querySelector('video')).toBeTruthy()
    })

    it('has no subtitle control for a video without subtitles', async () => {
      show('/a/ep2.mp4')
      await video()
      expect(screen.queryByRole('combobox')).toBeNull()
    })
  })
})

describe('keys with a player', () => {
  it('a focused video keeps ← and → for seeking; Esc still closes; PageDown steps to the next file', async () => {
    const { onSwitch, onClose, root } = show('/a/ep.mp4')
    const v = await video()
    v.focus()
    expect(fireEvent.keyDown(v, { key: 'ArrowRight' })).toBe(true) // not prevented: the browser seeks
    expect(fireEvent.keyDown(v, { key: 'ArrowLeft' })).toBe(true)
    await Promise.resolve()
    expect(onSwitch).not.toHaveBeenCalled()
    fireEvent.keyDown(v, { key: 'PageDown' })
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith('/a/ep2.mp4'))
    fireEvent.keyDown(v, { key: 'Escape' })
    await waitFor(() => expect(onClose).toHaveBeenCalledWith(true))
    // elsewhere in the viewer the arrows switch files as before
    onSwitch.mockClear()
    fireEvent.keyDown(root(), { key: 'ArrowRight' })
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith('/a/ep2.mp4'))
  })

  it('the subtitle picker keeps ← and → for itself like any select', async () => {
    const { onSwitch } = show('/a/ep.mp4')
    await video()
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowRight' })
    await Promise.resolve()
    expect(onSwitch).not.toHaveBeenCalled()
  })
})

describe('AudioView', () => {
  const TRACKS = [obj('a.mp3', 3), obj('b.jpg', 5), obj('c.mp3', 3), obj('d.mp3', 3)]
  beforeEach(() => listing(TRACKS))
  const box = () => screen.getByRole('checkbox', { name: '自动播放下一首' }) as HTMLInputElement

  it('shows a native audio player with the cover from audio_cover and the file name', async () => {
    settings.map.audio_cover = 'https://c/logo.svg'
    show('/a/a.mp3')
    const a = await audio()
    expect(a.hasAttribute('controls')).toBe(true)
    expect(a.getAttribute('src')).toBe('http://h/p/a/a.mp3?sign=sg')
    expect(document.querySelector('.vw-cover')?.getAttribute('src')).toBe('https://c/logo.svg')
    expect(screen.getAllByText('a.mp3').length).toBeGreaterThan(1) // top bar and the view
  })

  it('has no cover when none is set', async () => {
    show('/a/a.mp3')
    await audio()
    expect(document.querySelector('.vw-cover')).toBeNull()
  })

  it('starts by itself only when audio_autoplay says so', async () => {
    show('/a/a.mp3')
    prep(await audio()).ready()
    expect(spies.play).not.toHaveBeenCalled()
    cleanup()
    settings.map.audio_autoplay = 'true'
    show('/a/a.mp3')
    prep(await audio()).ready()
    expect(spies.play).toHaveBeenCalledTimes(1)
  })

  it('remembers the 自动播放下一首 choice in olw.audioNext', async () => {
    show('/a/a.mp3')
    await audio()
    expect(box().checked).toBe(false)
    fireEvent.click(box())
    expect(box().checked).toBe(true)
    expect(localStorage.getItem('olw.audioNext')).toBe('true')
    cleanup()
    show('/a/a.mp3')
    await audio()
    expect(box().checked).toBe(true)
  })

  it('when it ends moves on to the next audio file (skipping other files) and plays it even if autoplay is off', async () => {
    localStorage.setItem('olw.audioNext', 'true')
    const { onSwitch } = show('/a/a.mp3', { follow: true })
    const a = await audio()
    fireEvent(a, new Event('ended'))
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith('/a/c.mp3'))
    const b = await waitFor(() => {
      const el = document.querySelector('audio')!
      expect(el.getAttribute('src')).toContain('c.mp3')
      return el
    })
    prep(b).ready()
    expect(spies.play).toHaveBeenCalledTimes(1)
    // a track reached by hand does not autoplay: the carry-over is for the one auto-next picked
    fireEvent(b, new Event('ended'))
    await waitFor(() => expect(onSwitch).toHaveBeenLastCalledWith('/a/d.mp3'))
  })

  it('does nothing at the end when the box is off or no audio file follows', async () => {
    const { onSwitch } = show('/a/a.mp3')
    fireEvent(await audio(), new Event('ended'))
    await Promise.resolve()
    expect(onSwitch).not.toHaveBeenCalled()
    cleanup()
    localStorage.setItem('olw.audioNext', 'true')
    const second = show('/a/d.mp3')
    fireEvent(await audio(), new Event('ended'))
    await Promise.resolve()
    expect(second.onSwitch).not.toHaveBeenCalled()
  })

  it('a track opened by hand later does not inherit the autoplay of an earlier auto-next', async () => {
    localStorage.setItem('olw.audioNext', 'true')
    const { onSwitch } = show('/a/a.mp3', { follow: true })
    fireEvent(await audio(), new Event('ended'))
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith('/a/c.mp3'))
    await waitFor(() => expect(document.querySelector('audio')?.getAttribute('src')).toContain('c.mp3'))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowLeft' })
    await waitFor(() => expect(onSwitch).toHaveBeenLastCalledWith('/a/b.jpg'))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowLeft' })
    await waitFor(() => expect(document.querySelector('audio')?.getAttribute('src')).toContain('a.mp3'))
    prep(document.querySelector('audio')!).ready()
    expect(spies.play).not.toHaveBeenCalled()
  })

  it('the check box does not trap ← and →', async () => {
    const { onSwitch } = show('/a/a.mp3')
    await audio()
    box().focus()
    fireEvent.keyDown(box(), { key: 'ArrowRight' })
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith('/a/b.jpg'))
  })

  it('a focused audio element keeps the arrows; error 4 gives the no-play panel; closing unloads it', async () => {
    const { onSwitch } = show('/a/a.mp3')
    const a = await audio()
    expect(fireEvent.keyDown(a, { key: 'ArrowRight' })).toBe(true)
    await Promise.resolve()
    expect(onSwitch).not.toHaveBeenCalled()
    prep(a).fail(4)
    expect(await screen.findByText('浏览器无法播放这个格式')).toBeTruthy()
    expect(document.querySelector('audio')).toBeNull()
    expect(a.getAttribute('src')).toBeNull()
    expect(screen.queryByRole('button', { name: '用其他播放器打开' })).toBeNull() // video players: not for audio
  })

  it('unloads the audio when the viewer closes', async () => {
    show('/a/a.mp3')
    const a = await audio()
    cleanup()
    expect(spies.pause).toHaveBeenCalled()
    expect(a.getAttribute('src')).toBeNull()
  })
})
