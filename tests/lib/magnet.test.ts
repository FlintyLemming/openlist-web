// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { countKinds, linkKind, splitLinks, supportedBy, torrentToMagnet } from '~/lib/magnet'

const B = (s: string) => new TextEncoder().encode(s)
const cat = (...xs: Uint8Array[]) => {
  const o = new Uint8Array(xs.reduce((n, x) => n + x.length, 0))
  let i = 0
  for (const x of xs) {
    o.set(x, i)
    i += x.length
  }
  return o
}
const str = (s: string) => {
  const x = B(s)
  return cat(B(`${x.length}:`), x)
}
const T1 = B(
  'd8:announce31:http://tracker.example/announce4:infod6:lengthi12345e4:name9:hello.txt12:piece lengthi16384e6:pieces20:' +
    'a'.repeat(20) +
    'ee',
)
const tr1 = 'udp://t1.example:6969'
const tr2 = 'udp://t2.example:6969'
const info2 = cat(
  B('d5:filesld6:lengthi100e4:pathl'),
  str('e01.mkv'),
  B('eed6:lengthi200e4:pathl'),
  str('sub'),
  str('e02.mkv'),
  B('eee4:name'),
  str('剧集 S01'),
  B('12:piece lengthi16384e6:pieces20:'),
  B('b'.repeat(20)),
  B('e'),
)
const T2 = cat(B('d13:announce-listll'), str(tr1), B('el'), str(tr2), str(tr1), B('ee4:info'), info2, B('e'))

describe('magnet & link helpers', () => {
  it('splits links, classifies kinds, counts and checks tool support', () => {
    expect(splitLinks('  magnet:?xt=urn:btih:abc \n\n\r\nhttps://h/a.iso\r\n   \n')).toEqual([
      'magnet:?xt=urn:btih:abc',
      'https://h/a.iso',
    ])
    expect(
      ['magnet:?xt=urn:btih:x', 'MAGNET:?xt=1', 'http://h/a', 'HTTPS://h/b', 'ed2k://|file|a|1|h|/', 'ftp://h/c', 'thunder://xyz'].map(
        linkKind,
      ),
    ).toEqual(['magnet', 'magnet', 'http', 'http', 'ed2k', 'other', 'other'])
    expect(countKinds(['magnet:?a', 'http://h', 'https://h', 'ed2k://x'])).toEqual({
      magnet: 1,
      http: 2,
      ed2k: 1,
      other: 0,
    })
    const H = ['SimpleHttp', 'aria2']
    expect([
      supportedBy('SimpleHttp', 'magnet:?xt=urn:btih:x', H),
      supportedBy('SimpleHttp', 'https://h/a', H),
      supportedBy('SimpleHttp', 'ftp://h/a', H),
      supportedBy('aria2', 'magnet:?x', H),
    ]).toEqual([false, true, false, true])

    const E = 'ed2k://|file|a.iso|1|ABCD|/'
    expect(supportedBy('SimpleHttp', E, H)).toBe(false)
    expect(supportedBy('aria2', E, H)).toBe(false)
    expect(supportedBy('SimpleHttp', E, ['SimpleHttp', 'Thunder'])).toBe(true)
    expect(supportedBy('115 Cloud', E, ['115 Cloud', 'SimpleHttp'])).toBe(true)
    expect(supportedBy('SimpleHttp', 'magnet:?x', ['SimpleHttp', 'Thunder'])).toBe(false)
  })

  it('converts single- and multi-file torrents to magnet links and rejects bad torrents', async () => {
    expect(await torrentToMagnet(T1)).toBe(
      'magnet:?xt=urn:btih:8fba429427846487c7303dee262f887f23e749ec&dn=hello.txt&xl=12345&tr=http%3A%2F%2Ftracker.example%2Fannounce',
    )
    expect(await torrentToMagnet(T2)).toBe(
      'magnet:?xt=urn:btih:96d29c92d77d778963e53ce2df5cd570e16e0c18&dn=%E5%89%A7%E9%9B%86%20S01&xl=300&tr=udp%3A%2F%2Ft1.example%3A6969&tr=udp%3A%2F%2Ft2.example%3A6969',
    )
    await expect(torrentToMagnet(B('d4:infoi1ee'))).rejects.toThrow()
    await expect(torrentToMagnet(B('not a torrent'))).rejects.toThrow()
  })
})
