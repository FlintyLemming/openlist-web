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

import { audio, listing, obj, prep, show, spies, video } from './media/helpers'
import { settings } from './media/mocks'
import { beforeEach } from 'vitest'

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

describe('AudioView auto-next bookkeeping (fix round 1)', () => {
  const TRACKS = [obj('a.mp3', 3), obj('b.jpg', 5), obj('c.mp3', 3), obj('d.mp3', 3)]
  beforeEach(async () => {
    await listing(TRACKS)
    localStorage.setItem('olw.audioNext', 'true')
  })
  const srcIs = (name: string) => waitFor(() => expect(document.querySelector('audio')?.getAttribute('src')).toContain(name))

  it('a track that ends after the viewer closed does not move on', async () => {
    const { onSwitch } = show('/a/a.mp3')
    const a = await audio()
    cleanup()
    a.dispatchEvent(new Event('ended'))
    await new Promise((r) => setTimeout(r, 10))
    expect(onSwitch).not.toHaveBeenCalled()
  })

  it('the autoplay of an auto-next is used once: coming back to that track by Back or an address does not start it', async () => {
    const { onSwitch, setPath } = show('/a/a.mp3', { follow: true })
    fireEvent(await audio(), new Event('ended'))
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith('/a/c.mp3'))
    await srcIs('c.mp3')
    prep(document.querySelector('audio')!).ready()
    expect(spies.play).toHaveBeenCalledTimes(1)
    setPath('/a/a.mp3') // not through the viewer's own switching: a history step
    await srcIs('a.mp3')
    setPath('/a/c.mp3')
    await srcIs('c.mp3')
    prep(document.querySelector('audio')!).ready()
    expect(spies.play).toHaveBeenCalledTimes(1)
  })

  it('an auto-next that was not carried out does not leave autoplay behind for an address, but a plain switch clears it', async () => {
    // the switch to c.mp3 is not followed (the shell refused it), then the user steps on by hand
    const { onSwitch, setPath, root } = show('/a/a.mp3')
    fireEvent(await audio(), new Event('ended'))
    await waitFor(() => expect(onSwitch).toHaveBeenLastCalledWith('/a/c.mp3'))
    fireEvent.keyDown(root(), { key: 'ArrowRight' })
    await waitFor(() => expect(onSwitch).toHaveBeenLastCalledWith('/a/b.jpg'))
    setPath('/a/c.mp3') // reached some other way
    await srcIs('c.mp3')
    prep(document.querySelector('audio')!).ready()
    expect(spies.play).not.toHaveBeenCalled()
  })

  it('whereas the carried-over autoplay does apply when nothing else happened in between', async () => {
    const { onSwitch, setPath } = show('/a/a.mp3')
    fireEvent(await audio(), new Event('ended'))
    await waitFor(() => expect(onSwitch).toHaveBeenLastCalledWith('/a/c.mp3'))
    setPath('/a/c.mp3')
    await srcIs('c.mp3')
    prep(document.querySelector('audio')!).ready()
    expect(spies.play).toHaveBeenCalledTimes(1)
  })
})
