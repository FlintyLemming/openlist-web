import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library'
import { describe, expect, it, vi } from 'vitest'

vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...(await import('./media/mocks')).api }))
vi.mock('~/state/session', async (orig) => {
  const { settings } = await import('./media/mocks')
  return {
    ...(await orig<object>()),
    setting: (k: string) => settings.map[k] ?? '',
    settingBool: (k: string) => ['true', '1'].includes(settings.map[k] ?? ''),
    me: () => ({ base_path: '/' }),
    token: () => 'tok',
  }
})
vi.mock('~/ui/Toast', async (orig) => ({ ...(await orig<object>()), toast: (await import('./media/mocks')).toasts }))

import { setLocale } from '~/i18n'
import { listing, obj, prep, resume, show, spies, video, DURL } from './media/helpers'
import { settings, toasts } from './media/mocks'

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
})

describe('VideoView (fix round 1)', () => {
  it('plays inline on iPhone', async () => {
    show('/a/ep.mp4')
    expect((await video()).hasAttribute('playsinline')).toBe(true)
  })

  it('names the Android system player in the interface language', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)', platform: 'Linux armv81', maxTouchPoints: 5 })
    await setLocale('en')
    try {
      show('/a/ep.mp4')
      prep(await video()).fail(4)
      expect(await screen.findByRole('link', { name: 'System player (Android)' })).toBeTruthy()
      expect(screen.queryByText('安卓系统播放器')).toBeNull()
      expect(screen.getByRole('link', { name: 'MX Player' })).toBeTruthy() // brands stay as they are
    } finally {
      await setLocale('zh-CN')
    }
  })

  it('stops listening for pagehide when the view goes away', async () => {
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    show('/a/ep.mp4')
    await video()
    const added = add.mock.calls.filter((c) => c[0] === 'pagehide').map((c) => c[1])
    expect(added.length).toBe(1)
    cleanup()
    expect(remove.mock.calls.filter((c) => c[0] === 'pagehide').map((c) => c[1])).toEqual(added)
  })

  it('Tab reaches the player and its controls in a single-file folder, then wraps through a sentinel', async () => {
    await listing([obj('ep.mp4', 2)])
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList) // jsdom has no layout
    show('/a/ep.mp4')
    const v = await video()
    // jsdom cannot focus a video; a browser can, and then document.activeElement is the player
    let active: Element = screen.getByRole('button', { name: '关闭' })
    vi.spyOn(document, 'activeElement', 'get').mockImplementation(() => active)
    const first = screen.getByRole('button', { name: '复制直链' })
    // The player is the last stop, and the native controls inside it (timeline, mute, full screen, menu) are reached by
    // Tab while document.activeElement stays the player: Tab on it is left to the browser, never wrapped by the viewer...
    active = v
    expect(fireEvent.keyDown(v, { key: 'Tab' })).toBe(true)
    // ...and when focus leaves the dialog's end it lands on the sentinel, which hands it to the first control
    const sentinel = document.querySelector('.vw-sentinel') as HTMLElement
    expect(sentinel).toBeTruthy()
    const focus = vi.spyOn(first, 'focus')
    fireEvent.focus(sentinel)
    expect(focus).toHaveBeenCalled()
    // Tab from the close button is left to the browser, which goes on to the player
    active = screen.getByRole('button', { name: '关闭' })
    expect(fireEvent.keyDown(active, { key: 'Tab' })).toBe(true)
    // shift+Tab from the first control lands on the last real stop (the player), not on the sentinel
    active = first
    const toLast = vi.spyOn(v, 'focus')
    expect(fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })).toBe(false)
    expect(toLast).toHaveBeenCalled()
  })
})
