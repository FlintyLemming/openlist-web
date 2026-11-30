import { describe, expect, it } from 'vitest'
import { detectPlatform, externalPlayers, playerUrl, playersFor } from '~/lib/players'

const durl = 'http://h:5244/d/%E5%BD%B1%E8%A7%86/a%20b.mkv?sign=s1'

describe('external players', () => {
  it('detects the platform', () => {
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0)).toBe('MacOS')
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBe('iOS')
    expect(detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Win32', 0)).toBe('Windows')
    expect(detectPlatform('Mozilla/5.0 (X11; Linux x86_64)', 'Linux x86_64', 0)).toBe('Linux')
    expect(detectPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 'Linux armv81', 5)).toBe('Android')
    expect(detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'iPhone', 5)).toBe('iOS')
    expect(detectPlatform('Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)', 'Linux x86_64', 0)).toBe('Linux')
  })
  it('lists the players of a platform', () => {
    expect(playersFor('MacOS').map((p) => p.id)).toContain('iina')
    expect(playersFor('MacOS').map((p) => p.id)).not.toContain('potplayer')
    expect(playersFor('Windows').map((p) => p.id)).toContain('potplayer')
    expect(playersFor('Android').map((p) => p.id)).toEqual(expect.arrayContaining(['vlc', 'nplayer', 'mxplayer']))
    for (const p of ['Windows', 'MacOS', 'Linux', 'Android', 'iOS'] as const) expect(playersFor(p).length).toBeGreaterThan(0)
  })
  it('has the old frontend list without the entries that need an item (Emby)', () => {
    const ids = externalPlayers.map((p) => p.id)
    expect(ids).toEqual(['potplayer', 'vlc', 'mpv', 'iina', 'figplayer', 'omniplayer', 'vivid', 'infuse', 'nplayer', 'fileball', 'iplay', 'mxplayer', 'mxplayerpro', 'android'])
    expect(externalPlayers.every((p) => !p.scheme.includes('$itemId') && !p.scheme.includes('$serverId'))).toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
  })
  const url = (id: string, d = durl, name = 'a b.mkv') => playerUrl(externalPlayers.find((p) => p.id === id)!, { durl: d, name })
  it('fills the schemes', () => {
    expect(url('iina')).toBe('iina://weblink?url=http%3A%2F%2Fh%3A5244%2Fd%2F%25E5%25BD%25B1%25E8%25A7%2586%2Fa%2520b.mkv%3Fsign%3Ds1')
    expect(url('vlc')).toBe(`vlc://${durl}`)
    expect(url('potplayer')).toBe(`potplayer://${durl}`)
    expect(url('nplayer')).toBe(`nplayer-${durl}`)
    expect(url('infuse')).toBe(`infuse://x-callback-url/play?url=${encodeURIComponent(durl)}`)
    expect(url('mxplayer')).toBe(`intent:${encodeURIComponent(durl)}#Intent;package=com.mxtech.videoplayer.ad;type=video/*;end`)
  })
  it('iPlay gets the Base64 of the link, as UTF-8 bytes', () => {
    expect(url('iplay')).toBe(`iplay://play/any?type=url&url=${btoa(durl)}`)
    const zh = 'http://h/d/影视/中文.mkv?sign=s'
    const b64 = url('iplay', zh).split('&url=')[1]!
    expect(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))).toBe(zh)
    expect(b64).toBe(Buffer.from(zh, 'utf8').toString('base64'))
  })
  it('replaces every occurrence of a placeholder', () => {
    expect(playerUrl({ id: 'x', name: 'x', platforms: ['Linux'], scheme: 'x://$b64url/$b64url?u=$edurl&v=$edurl' }, { durl: 'a b', name: 'n' }))
      .toBe(`x://${btoa('a b')}/${btoa('a b')}?u=a%20b&v=a%20b`)
  })
})
