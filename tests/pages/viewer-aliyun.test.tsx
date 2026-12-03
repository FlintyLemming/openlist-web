import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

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
const hls = vi.hoisted(() => ({
  supported: true,
  instances: [] as { loadSource: ReturnType<typeof vi.fn>; attachMedia: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn>; error?: (event: string, data: { fatal: boolean }) => void }[],
}))
vi.mock('hls.js', () => ({
  default: class {
    static isSupported = () => hls.supported
    static Events = { ERROR: 'error' }
    loadSource = vi.fn()
    attachMedia = vi.fn()
    destroy = vi.fn()
    error?: (event: string, data: { fatal: boolean }) => void
    on(_: string, handler: (event: string, data: { fatal: boolean }) => void) { this.error = handler }
    constructor() { hls.instances.push(this) }
  },
}))

import { REFRESH_MS } from '~/pages/viewer/AliyunVideoView'
import { Viewer } from '~/pages/viewer/Viewer'
import { fileSource } from '~/pages/viewer/source'
import { clearStoredPasswords, setStoredPassword } from '~/state/files'
import { got, prep, resume, show, spies, video } from './media/helpers'
import { api, settings } from './media/mocks'

const reply = (suffix = '') => ({
  code: 200, message: '', data: { video_preview_play_info: { live_transcoding_task_list: [
    { template_id: 'LD', url: '' },
    { template_id: 'HD', url: `https://media.test/hd.m3u8${suffix}` },
    { template_id: 'FHD', url: `https://media.test/fhd.m3u8${suffix}` },
  ] } },
})
const choose = (name: string, value: string) => fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } })
const instance = async (index = 0) => waitFor(() => { expect(hls.instances[index]).toBeTruthy(); return hls.instances[index] })

beforeAll(async () => { await import('~/pages/viewer/AliyunVideoView') })
beforeEach(() => {
  clearStoredPasswords()
  hls.instances.length = 0
  hls.supported = true
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('')
  api.fsGet.mockImplementation(async (path: string) => ({ code: 200, message: '', data: { ...got(path.split('/').pop()!), provider: 'AliyundriveOpen' } }))
  api.fsVideoPreview.mockReset().mockResolvedValue(reply())
})

describe('Aliyun video preview', () => {
  it('defaults to Aliyun, requests the folder password, filters unavailable qualities and plays the last available one', async () => {
    setStoredPassword('/a', 'secret')
    show('/a/ep.mp4')
    const player = await instance()
    expect(api.fsVideoPreview).toHaveBeenCalledWith('/a/ep.mp4', 'secret', expect.any(AbortSignal))
    expect((screen.getByRole('combobox', { name: '预览方式' }) as HTMLSelectElement).value).toBe('-2')
    expect((screen.getByRole('combobox', { name: '清晰度' }) as HTMLSelectElement).value).toBe('FHD')
    expect(screen.queryByRole('option', { name: 'LD' })).toBeNull()
    expect(player.loadSource).toHaveBeenCalledWith('https://media.test/fhd.m3u8')
    expect(player.attachMedia).toHaveBeenCalledWith(await video())
    expect((await video()).getAttribute('src')).toBeNull()
  })

  it.each(['Local', 'AliyundriveShare', 'unknown'])('does not offer Aliyun for %s storage', async (provider) => {
    api.fsGet.mockResolvedValue({ code: 200, message: '', data: { ...got('ep.mp4'), provider } })
    show('/a/ep.mp4')
    expect((await video()).src).toBe('http://h/p/a/ep.mp4?sign=sg')
    expect(screen.queryByRole('option', { name: '阿里云播放器' })).toBeNull()
    expect(api.fsVideoPreview).not.toHaveBeenCalled()
  })

  it('supports the legacy Aliyundrive provider but does not expose filesystem preview to share sources', async () => {
    const data = { ...got('ep.mp4'), provider: 'Aliyundrive' }
    api.fsGet.mockResolvedValue({ code: 200, message: '', data })
    show('/a/ep.mp4')
    await instance()
    cleanup()
    api.fsVideoPreview.mockClear()
    const source = fileSource()
    delete source.videoPreview
    render(() => <Viewer path="/ep.mp4" initial={data} writable={false} source={source} onSwitch={vi.fn()} onClose={vi.fn()} />)
    await video()
    expect(screen.queryByRole('option', { name: '阿里云播放器' })).toBeNull()
    expect(api.fsVideoPreview).not.toHaveBeenCalled()
  })

  it('does not offer video transcoding for audio on Aliyun storage', async () => {
    show('/a/ep.mp3')
    await waitFor(() => expect(document.querySelector('audio')).toBeTruthy())
    expect(screen.queryByRole('option', { name: '阿里云播放器' })).toBeNull()
    expect(api.fsVideoPreview).not.toHaveBeenCalled()
  })

  it('uses native HLS when available without creating an Hls.js instance', async () => {
    vi.mocked(HTMLMediaElement.prototype.canPlayType).mockReturnValue('probably')
    show('/a/ep.mp4')
    expect((await video()).src).toBe('https://media.test/fhd.m3u8')
    expect(hls.instances).toHaveLength(0)
  })

  it.each([true, false])('keeps the position and playing=%s when switching quality', async (playing) => {
    show('/a/ep.mp4')
    const first = await instance()
    const v = await video()
    const p = prep(v)
    p.ready()
    p.at(160)
    Object.defineProperty(v, 'paused', { configurable: true, get: () => !playing })
    choose('清晰度', 'HD')
    const second = await instance(1)
    expect(first.destroy).toHaveBeenCalledTimes(1)
    expect(second.loadSource).toHaveBeenCalledWith('https://media.test/hd.m3u8')
    expect(await video()).toBe(v)
    p.at(0)
    p.ready()
    expect(v.currentTime).toBe(160)
    expect(spies.play).toHaveBeenCalledTimes(playing ? 1 : 0)
  })

  it('refreshes URLs every 14 minutes without resetting the selected quality or position; cleans up on close', async () => {
    vi.useFakeTimers()
    show('/a/ep.mp4')
    await vi.advanceTimersByTimeAsync(0)
    choose('清晰度', 'HD')
    await vi.advanceTimersByTimeAsync(0)
    const current = document.querySelector('video')!
    const q = prep(current)
    q.ready()
    q.at(90)
    const before = api.fsVideoPreview.mock.calls.length
    api.fsVideoPreview.mockResolvedValue(reply('?fresh=2'))
    await vi.advanceTimersByTimeAsync(REFRESH_MS)
    expect(api.fsVideoPreview).toHaveBeenCalledTimes(before + 1)
    expect((screen.getByRole('combobox', { name: '清晰度' }) as HTMLSelectElement).value).toBe('HD')
    expect(hls.instances.at(-1)!.loadSource).toHaveBeenCalledWith('https://media.test/hd.m3u8?fresh=2')
    q.at(0)
    q.ready()
    expect(current.currentTime).toBe(90)
    const last = hls.instances.at(-1)!
    cleanup()
    expect(last.destroy).toHaveBeenCalledTimes(1)
    expect(api.fsVideoPreview.mock.calls.at(-1)![2].aborted).toBe(true)
    await vi.advanceTimersByTimeAsync(REFRESH_MS)
    expect(api.fsVideoPreview).toHaveBeenCalledTimes(before + 1)
  })

  it('allows switching to the native player, saves progress and keeps custom iframe previews', async () => {
    settings.map.iframe_previews = JSON.stringify({ mp4: { custom: 'https://preview.test/?url=$url' } })
    show('/a/ep.mp4')
    const player = await instance()
    const p = prep(await video())
    p.ready()
    p.at(120)
    choose('预览方式', '-1')
    await waitFor(() => expect((screen.getByRole('combobox', { name: '预览方式' }) as HTMLSelectElement).value).toBe('-1'))
    expect((await video()).src).toBe('http://h/p/a/ep.mp4?sign=sg')
    expect(player.destroy).toHaveBeenCalledTimes(1)
    expect(resume().get('/a/ep.mp4')).toBe(120)
    choose('预览方式', '0')
    await waitFor(() => expect(document.querySelector('iframe')).toBeTruthy())
    expect(document.querySelector('video')).toBeNull()
    choose('预览方式', '-2')
    await instance(1)
    expect(api.fsVideoPreview).toHaveBeenCalledTimes(2)
  })

  it.each([
    { code: 403, message: 'no preview permission', data: null },
    { code: 200, message: '', data: { video_preview_play_info: { live_transcoding_task_list: [] } } },
  ])('shows an actionable error and retries when preview is unavailable ($code)', async (response) => {
    api.fsVideoPreview.mockResolvedValueOnce(response)
    show('/a/ep.mp4')
    const retry = await screen.findByRole('button', { name: '重试' })
    expect(document.querySelector('video')).toBeNull()
    expect(screen.getByRole('option', { name: '内置预览' })).toBeTruthy()
    fireEvent.click(retry)
    await instance()
    expect(api.fsVideoPreview).toHaveBeenCalledTimes(2)
  })

  it('does not stop existing playback on refresh failure and allows retrying', async () => {
    vi.useFakeTimers()
    show('/a/ep.mp4')
    await vi.advanceTimersByTimeAsync(0)
    const player = hls.instances[0]
    const v = document.querySelector('video')!
    prep(v).ready()
    api.fsVideoPreview.mockResolvedValueOnce({ code: 500, message: 'temporary error', data: null })
    await vi.advanceTimersByTimeAsync(REFRESH_MS)
    expect(screen.getByText('temporary error')).toBeTruthy()
    expect(document.querySelector('video')).toBe(v)
    expect(player.destroy).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    await vi.advanceTimersByTimeAsync(0)
    expect(screen.queryByText('temporary error')).toBeNull()
  })

  it('ignores nonfatal HLS errors, reports fatal errors, and can recover by changing quality', async () => {
    show('/a/ep.mp4')
    const first = await instance()
    first.error!('error', { fatal: false })
    expect(screen.queryByText('阿里云转码视频播放失败')).toBeNull()
    first.error!('error', { fatal: true })
    expect(await screen.findByText('阿里云转码视频播放失败')).toBeTruthy()
    expect(first.destroy).toHaveBeenCalledTimes(1)
    choose('清晰度', 'HD')
    const second = await instance(1)
    expect(second.attachMedia).toHaveBeenCalledWith(await video())
    expect(screen.queryByText('阿里云转码视频播放失败')).toBeNull()
  })

  it('retries a fatal HLS error even when the preview API returns the same URL', async () => {
    show('/a/ep.mp4')
    const first = await instance()
    const p = prep(await video())
    p.ready()
    p.at(80)
    first.error!('error', { fatal: true })
    fireEvent.click(await screen.findByRole('button', { name: '重试' }))
    const second = await instance(1)
    const v = await video()
    prep(v).ready()
    expect(second.attachMedia).toHaveBeenCalledWith(v)
    expect(v.currentTime).toBe(80)
    expect(api.fsVideoPreview).toHaveBeenCalledTimes(2)
  })

  it('offers retry and native preview when the browser supports neither native HLS nor MSE', async () => {
    hls.supported = false
    show('/a/ep.mp4')
    expect(await screen.findByText('阿里云转码视频播放失败')).toBeTruthy()
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy()
    expect(screen.getByRole('option', { name: '内置预览' })).toBeTruthy()
  })

  it('aborts requests on switching previews and ignores their late responses', async () => {
    let resolve!: (data: ReturnType<typeof reply>) => void
    api.fsVideoPreview.mockImplementationOnce(() => new Promise((r) => { resolve = r }))
    show('/a/ep.mp4')
    await waitFor(() => expect(api.fsVideoPreview).toHaveBeenCalledTimes(1))
    const signal = api.fsVideoPreview.mock.calls[0][2]
    choose('预览方式', '-1')
    await video()
    expect(signal.aborted).toBe(true)
    resolve(reply())
    await Promise.resolve()
    expect(hls.instances).toHaveLength(0)
    expect(screen.queryByRole('combobox', { name: '清晰度' })).toBeNull()
  })
})
