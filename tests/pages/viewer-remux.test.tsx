import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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
type Fn = ReturnType<typeof vi.fn>
const ts = vi.hoisted(() => ({
  supported: true,
  instances: [] as { source: { type: string; url?: string }; attachMediaElement: Fn; load: Fn; destroy: Fn; error?: () => void }[],
}))
vi.mock('mpegts.js', () => ({
  default: {
    isSupported: () => ts.supported,
    Events: { ERROR: 'error' },
    LoggingControl: { applyConfig: vi.fn() },
    createPlayer(source: { type: string; url?: string }) {
      const p: (typeof ts.instances)[number] = { source, attachMediaElement: vi.fn(), load: vi.fn(), destroy: vi.fn() }
      ts.instances.push(p)
      return { ...p, on: (_: string, handler: () => void) => void (p.error = handler) }
    },
  },
}))
const hls = vi.hoisted(() => ({ instances: [] as { loadSource: Fn; destroy: Fn }[] }))
vi.mock('hls.js', () => ({
  default: class {
    static isSupported = () => true
    static Events = { ERROR: 'error' }
    loadSource = vi.fn()
    attachMedia = vi.fn()
    destroy = vi.fn()
    on() {}
    constructor() { hls.instances.push(this) }
  },
}))

import { remuxType } from '~/pages/viewer/media'
import { got, prep, resume, show, spies, video } from './media/helpers'
import { api } from './media/mocks'

const player = async (index = 0) => waitFor(() => { expect(ts.instances[index]).toBeTruthy(); return ts.instances[index]! })
const asVideo = (provider = 'Local') =>
  api.fsGet.mockImplementation(async (p: string) => ({ code: 200, message: '', data: { ...got(p.slice(p.lastIndexOf('/') + 1)), type: 2, provider } }))

beforeEach(() => {
  ts.instances.length = 0
  ts.supported = true
  hls.instances.length = 0
  asVideo()
})

describe('remuxType', () => {
  it('names FLV and MPEG-TS by extension, in any case, and nothing else', () => {
    expect(remuxType('a.flv')).toBe('flv')
    expect(remuxType('A.FLV')).toBe('flv')
    expect(remuxType('disc.m2ts')).toBe('m2ts')
    for (const name of ['a.mp4', 'a.mkv', 'flv', '.flv', 'a.flv.mp4', 'a.constructor', 'a.__proto__']) expect(remuxType(name)).toBeNull()
  })
})

describe('VideoView with an FLV or MPEG-TS file', () => {
  it.each([['ep.flv', 'flv'], ['ep.m2ts', 'm2ts']])('remuxes %s through mpegts.js instead of handing the browser a container it cannot open', async (name, type) => {
    show(`/a/${name}`)
    const p = await player()
    const v = await video()
    expect(p.source).toEqual({ type, url: `http://h/p/a/${name}?sign=sg` })
    expect(p.attachMediaElement).toHaveBeenCalledWith(v)
    expect(p.load).toHaveBeenCalledTimes(1)
    expect(v.getAttribute('src')).toBeNull()
    expect(screen.queryByText('浏览器无法播放这个格式')).toBeNull()
  })

  it('leaves files the browser opens itself to the native player', async () => {
    show('/a/ep.mp4')
    expect((await video()).getAttribute('src')).toBe('http://h/p/a/ep.mp4?sign=sg')
    await new Promise((r) => setTimeout(r, 0))
    expect(ts.instances).toHaveLength(0)
  })

  it('turns into the can’t-play panel when mpegts.js gives up, and lets go of its player', async () => {
    show('/a/ep.flv')
    const p = await player()
    p.error!()
    expect(await screen.findByText('浏览器无法播放这个格式')).toBeTruthy()
    expect(document.querySelector('video')).toBeNull()
    expect(p.destroy).toHaveBeenCalledTimes(1)
    expect(screen.getAllByRole('button', { name: '下载' }).length).toBeGreaterThan(1)
  })

  it('shows the same panel when the browser has no Media Source', async () => {
    ts.supported = false
    show('/a/ep.flv')
    expect(await screen.findByText('浏览器无法播放这个格式')).toBeTruthy()
    expect(ts.instances).toHaveLength(0)
  })

  it('a decode error on the element is the same panel', async () => {
    show('/a/ep.flv')
    await player()
    prep(await video()).fail(3)
    expect(await screen.findByText('浏览器无法播放这个格式')).toBeTruthy()
  })

  it('resumes where it was left and saves on close; closing destroys the player and unloads the element', async () => {
    resume().set('/a/ep.flv', 723, 3000)
    show('/a/ep.flv')
    const p = await player()
    const v = await video()
    const m = prep(v)
    m.ready()
    expect(v.currentTime).toBe(723)
    m.at(800)
    cleanup()
    expect(resume().get('/a/ep.flv')).toBe(800)
    expect(p.destroy).toHaveBeenCalledTimes(1)
    expect(spies.load).toHaveBeenCalled()
  })

  it('plays Aliyun’s transcode as HLS, and remuxes the original when switched to the built-in preview', async () => {
    asVideo('AliyundriveOpen')
    api.fsVideoPreview.mockResolvedValue({
      code: 200, message: '', data: { video_preview_play_info: { live_transcoding_task_list: [{ template_id: 'FHD', url: 'https://media.test/fhd.m3u8' }] } },
    })
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('')
    show('/a/ep.flv')
    await waitFor(() => expect(hls.instances[0]?.loadSource).toHaveBeenCalledWith('https://media.test/fhd.m3u8'))
    expect(ts.instances).toHaveLength(0)
    fireEvent.change(screen.getByRole('combobox', { name: '预览方式' }), { target: { value: '-1' } })
    const p = await player()
    expect(p.source.url).toBe('http://h/p/a/ep.flv?sign=sg')
    expect(hls.instances[0]!.destroy).toHaveBeenCalledTimes(1)
  })
})
