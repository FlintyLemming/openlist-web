import { afterEach, describe, expect, it } from 'vitest'
import { setLocale } from '~/i18n'
import { bodyFor, toolLabel, TOOLS, toolStatus } from '~/pages/transfer/tools'

afterEach(async () => {
  await setLocale('zh-CN')
})

describe('transfer tools catalog', () => {
  it('lists all 12 configurable downloaders with exact endpoints and fields', () => {
    expect(TOOLS.map((t) => t.name)).toEqual([
      'aria2', 'qBittorrent', 'Transmission', '115 Cloud', '115 Open',
      '123Pan', '123 Open', 'PikPak', 'Thunder', 'ThunderX', 'ThunderBrowser', 'GuangYaPan',
    ])
    expect(TOOLS.map((t) => t.endpoint)).toEqual([
      'set_aria2', 'set_qbit', 'set_transmission', 'set_115', 'set_115_open',
      'set_123_pan', 'set_123_open', 'set_pikpak', 'set_thunder', 'set_thunderx', 'set_thunder_browser', 'set_guangyapan',
    ])
    const by = (n: string) => TOOLS.find((t) => t.name === n)!
    expect(by('aria2').fields.map((f) => [f.key, f.setting, f.kind])).toEqual([
      ['uri', 'aria2_uri', 'url'],
      ['secret', 'aria2_secret', 'secret'],
    ])
    expect(by('qBittorrent').fields.map((f) => [f.key, f.setting, f.kind])).toEqual([
      ['url', 'qbittorrent_url', 'url'],
      ['seedtime', 'qbittorrent_seedtime', 'minutes'],
    ])
    expect(by('Transmission').fields.map((f) => f.setting)).toEqual(['transmission_uri', 'transmission_seedtime'])
    expect(by('123Pan').fields.map((f) => f.setting)).toEqual(['123_temp_dir'])
    expect(by('123 Open').fields.map((f) => [f.key, f.setting])).toEqual([
      ['temp_dir', '123_open_temp_dir'],
      ['callback_url', '123_open_callback_url'],
    ])
    expect(['115 Cloud', '115 Open', 'PikPak', 'Thunder', 'ThunderX', 'ThunderBrowser', 'GuangYaPan'].map((n) => by(n).fields[0]!.setting))
      .toEqual(['115_temp_dir', '115_open_temp_dir', 'pikpak_temp_dir', 'thunder_temp_dir', 'thunderx_temp_dir', 'thunder_browser_temp_dir', 'guangyapan_temp_dir'])
  })

  it('coerces bodyFor values to strings and computes toolStatus from readiness and first field only', () => {
    const by = (n: string) => TOOLS.find((t) => t.name === n)!
    expect(bodyFor(by('qBittorrent'), { url: 'http://x', seedtime: 30 })).toEqual({ url: 'http://x', seedtime: '30' })
    expect(toolStatus(by('aria2'), new Set(['aria2']), { aria2_uri: 'http://a' })).toBe('ready')
    expect(toolStatus(by('aria2'), new Set(), { aria2_uri: '' })).toBe('unset')
    expect(toolStatus(by('aria2'), new Set(), { aria2_uri: 'http://a' })).toBe('not_ready')
    expect(toolStatus(by('aria2'), new Set(), { aria2_uri: '', aria2_secret: 's' })).toBe('unset')
    expect(toolStatus(by('qBittorrent'), new Set(), { qbittorrent_url: '', qbittorrent_seedtime: '0' })).toBe('unset')
    expect(toolStatus(by('123 Open'), new Set(), { '123_open_temp_dir': '', '123_open_callback_url': 'http://cb' })).toBe('unset')
    expect(toolStatus(by('115 Cloud'), new Set(), {})).toBe('unset')
    expect([toolLabel('SimpleHttp'), toolLabel('Thunder'), toolLabel('aria2'), toolLabel('Unknown')]).toEqual(['HTTP', '迅雷', 'aria2', 'Unknown'])
  })

  it('localizes 115 Open and 123 Open in both zh-CN and en', async () => {
    await setLocale('zh-CN')
    expect([toolLabel('115 Open'), toolLabel('123 Open')]).toEqual(['115 开放平台', '123 开放平台'])
    await setLocale('en')
    expect([toolLabel('115 Open'), toolLabel('123 Open')]).toEqual(['115 Open', '123 Open'])
  })
})
