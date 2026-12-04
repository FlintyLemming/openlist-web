import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'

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

import { ASS, blobs, GBK_SRT, obj, prep, readBlob, revoked, show, video } from './media/helpers'
import { settings, toasts } from './media/mocks'
import { initViewport } from '~/state/viewport'
import { closeMenu } from '~/ui/Menu'
import { useNarrow } from '../viewport'

describe('subtitles', () => {
  afterEach(() => {
    closeMenu()
    initViewport(undefined)
  })
  const track = () => document.querySelector('track') as HTMLTrackElement | null
  const pick = () => screen.getByRole('combobox', { name: '字幕' }) as HTMLSelectElement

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

  it('on a phone the choice is in ⋯, so the bar keeps its room for the name', async () => {
    useNarrow()
    show('/a/ep.mp4')
    await video()
    await waitFor(() => expect(track()?.getAttribute('src')).toBe('blob:t1'))
    expect(screen.queryByRole('combobox', { name: '字幕' })).toBeNull()
    const choices = () => {
      fireEvent.click(screen.getByRole('button', { name: '更多' }))
      return screen.getAllByRole('menuitemradio')
    }
    expect(choices().map((m) => [m.textContent, m.getAttribute('aria-checked')])).toEqual([
      ['字幕：关闭', 'false'],
      ['字幕：chs.srt', 'true'],
      ['字幕：eng.ass', 'false'],
    ])
    fireEvent.click(screen.getByRole('menuitemradio', { name: '字幕：关闭' }))
    await waitFor(() => expect(track()).toBeNull())
    closeMenu()
    expect(choices().find((m) => m.getAttribute('aria-checked') === 'true')!.textContent).toBe('字幕：关闭')
  })

  it('on a phone the previewer is chosen in ⋯ too', async () => {
    useNarrow()
    settings.map.iframe_previews = JSON.stringify({ mp4: { custom: 'https://preview.test/?url=$url' } })
    show('/a/ep2.mp4')
    await video()
    expect(screen.queryByRole('combobox', { name: '预览方式' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '更多' }))
    expect(screen.getAllByRole('menuitemradio').map((m) => [m.textContent, m.getAttribute('aria-checked')])).toEqual([
      ['内置预览', 'true'],
      ['用 custom 预览', 'false'],
    ])
    fireEvent.click(screen.getByRole('menuitemradio', { name: '用 custom 预览' }))
    await waitFor(() => expect(document.querySelector('iframe')).toBeTruthy())
    expect(document.querySelector('video')).toBeNull()
  })

  it('has no subtitle control for a video without subtitles', async () => {
    show('/a/ep2.mp4')
    await video()
    expect(screen.queryByRole('combobox')).toBeNull()
  })
})
