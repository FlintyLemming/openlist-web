import { describe, expect, it } from 'vitest'
import { belowBase, parseTaskName, redactTaskName, taskDest, taskTitle, taskUrl } from '~/lib/task-name'

const U = 'b3c86269-cf12-4c25-a74c-4e4b125232ce'
const TMP = `/mnt/d/Projects/openlist-web/.dev-backend/data/temp/SimpleHttp/${U}`

describe('the names v4.2.10 gives (seen live)', () => {
  it('offline download', () => {
    const url = 'http://127.0.0.1:5398/slow?size=200000&secs=16&cd=%E6%85%A2%E9%80%9F%20%E6%96%87%E4%BB%B6.bin'
    const p = parseTaskName('offline_download', `download ${url} to (/本地存储/_p2probe)`)
    expect(p).toEqual({ kind: 'download', url, dst: '/本地存储/_p2probe' })
    expect([taskTitle(p), taskDest(p), taskUrl(p)]).toEqual(['slow', '/本地存储/_p2probe', url])
  })
  it('transfer out of a local tool’s temp folder', () => {
    const p = parseTaskName('offline_download_transfer', `transfer [](${TMP}/config.json) to [/本地存储](/_p2probe)`)
    expect(p).toEqual({ kind: 'transfer', src: `${TMP}/config.json`, dst: '/本地存储/_p2probe', uuid: U, group: 'config.json' })
    expect(taskTitle(p)).toBe('config.json')
  })
  it('streamed transfer (SimpleHttp 边下边传)', () => {
    expect(
      parseTaskName(
        'offline_download_transfer',
        'upload [stream.bin](http://127.0.0.1:5398/slow?size=50000&secs=4&cd=stream.bin) to [/本地存储](/_p2probe)',
      ),
    ).toEqual({
      kind: 'stream',
      name: 'stream.bin',
      url: 'http://127.0.0.1:5398/slow?size=50000&secs=4&cd=stream.bin',
      dst: '/本地存储/_p2probe',
    })
  })
  it('copy, merge, move, and a mount at /', () => {
    expect(parseTaskName('copy', 'copy [/本地存储](/_p2probe/config.json) to [/本地存储](/_p2probe/sub)')).toEqual({
      kind: 'copy',
      src: '/本地存储/_p2probe/config.json',
      dst: '/本地存储/_p2probe/sub',
    })
    expect(parseTaskName('copy', 'merge [/本地存储](/a/dir) to [/本地存储](/b)').kind).toBe('merge')
    expect(parseTaskName('move', 'move [/本地存储](/a/x.txt) to [/阿里云盘](/b)')).toEqual({
      kind: 'move',
      src: '/本地存储/a/x.txt',
      dst: '/阿里云盘/b',
    })
    expect(parseTaskName('copy', 'copy [/](/a.txt) to [/](/b)')).toEqual({ kind: 'copy', src: '/a.txt', dst: '/b' })
  })
  it('decompress, without its password', () => {
    const p = parseTaskName(
      'decompress',
      'decompress [/本地存储](/_p2probe/Extras.zip)[/] to [/本地存储](/_p2probe/sub) with password <S3cr3t>',
    )
    expect(p).toEqual({ kind: 'decompress', src: '/本地存储/_p2probe/Extras.zip', inner: '/', dst: '/本地存储/_p2probe/sub' })
    expect(taskTitle(p)).toBe('Extras.zip')
  })
  it('uploads and decompress uploads', () => {
    expect(parseTaskName('decompress_upload', 'upload Extras to [/本地存储](/_p2probe/sub)')).toEqual({
      kind: 'upload',
      name: 'Extras',
      dst: '/本地存储/_p2probe/sub',
    })
    expect(parseTaskName('upload', 'upload 上传 任务.txt to [/本地存储](/_p2probe)')).toEqual({
      kind: 'upload',
      name: '上传 任务.txt',
      dst: '/本地存储/_p2probe',
    })
  })
})

describe('transfer groups', () => {
  it('finds the temp-folder id and the first name after it (cloud tools, Windows hosts)', () => {
    expect(
      parseTaskName(
        'offline_download_transfer',
        'transfer [](/tmp/qBittorrent/0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0/某剧 第一季/E01.mkv) to [/本地存储](/下载/某剧 第一季)',
      ),
    ).toMatchObject({ uuid: '0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0', group: '某剧 第一季', dst: '/本地存储/下载/某剧 第一季' })
    expect(
      parseTaskName(
        'offline_download_transfer',
        'transfer [/115网盘](/temp/2b6f0c1e-1111-4222-8333-944455556666/a.iso) to [/本地存储](/下载)',
      ),
    ).toEqual({
      kind: 'transfer',
      src: '/115网盘/temp/2b6f0c1e-1111-4222-8333-944455556666/a.iso',
      dst: '/本地存储/下载',
      uuid: '2b6f0c1e-1111-4222-8333-944455556666',
      group: 'a.iso',
    })
    const w = parseTaskName(
      'offline_download_transfer',
      'transfer [](C:\\OpenList\\data\\temp\\aria2\\0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0\\剧 S01\\E01.mkv) to [/本地存储](/下载/剧 S01)',
    )
    expect(w).toMatchObject({ uuid: '0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0', group: '剧 S01' })
    expect(taskTitle(w)).toBe('E01.mkv')
    expect(parseTaskName('offline_download_transfer', 'transfer [](/tmp/no-id/x.bin) to [/本地存储](/d)')).toMatchObject({
      uuid: null,
      group: null,
    })
  })
})

describe('awkward names', () => {
  it('splits at the right place', () => {
    expect(parseTaskName('offline_download_transfer', `transfer [](/tmp/aria2/${U}/a) to [b](c 🎬#?%&.txt) to [/本地存储](/下载)`)).toEqual({
      kind: 'transfer',
      src: `/tmp/aria2/${U}/a) to [b](c 🎬#?%&.txt`,
      dst: '/本地存储/下载',
      uuid: U,
      group: 'a) to [b](c 🎬#?%&.txt',
    })
    expect(parseTaskName('upload', 'upload a to [b].txt to [/本地存储](/x)')).toEqual({
      kind: 'upload',
      name: 'a to [b].txt',
      dst: '/本地存储/x',
    })
    expect(parseTaskName('offline_download', 'download http://h/f.iso to (/本地存储/a to (b))')).toEqual({
      kind: 'download',
      url: 'http://h/f.iso',
      dst: '/本地存储/a to (b)',
    })
    expect(parseTaskName('offline_download_transfer', 'upload [x](y.bin](http://h/f) to [/m](/p)')).toEqual({
      kind: 'stream',
      name: 'x](y.bin',
      url: 'http://h/f',
      dst: '/m/p',
    })
  })
  it('falls back to the raw name instead of throwing', () => {
    expect(parseTaskName('copy', 'something new')).toEqual({ kind: 'raw', name: 'something new' })
    expect(parseTaskName('upload', `transfer [](/t/${U}/a) to [/m](/d)`).kind).toBe('raw')
    expect([
      taskTitle({ kind: 'raw', name: 'x' }),
      taskDest({ kind: 'raw', name: 'x' }),
      taskUrl({ kind: 'raw', name: 'x' }),
    ]).toEqual(['x', null, null])
  })
  it('never exposes the archive password', () => {
    for (const name of [
      'decompress [/m](/a.zip)[/] to [/m](/d) with password <)[x] to [y](z) with password <w>',
      'decompress ??? with password <S3cr3t>',
      'decompress [/m](/a.zip)[/] to [/m](/d with password <x) with password <S3cr3t>',
    ]) {
      expect(JSON.stringify(parseTaskName('decompress', name)) + redactTaskName('decompress', name)).not.toMatch(
        /S3cr3t|\[x\]|<w/,
      )
    }
    expect(
      parseTaskName('decompress', 'decompress [/m](/a.zip)[/] to [/m](/d) with password <)[x] to [y](z) with password <w>'),
    ).toEqual({ kind: 'decompress', src: '/m/a.zip', inner: '/', dst: '/m/d' })
    expect(redactTaskName('decompress', 'decompress ??? with password <S3cr3t>')).toBe('decompress ???')
    expect(redactTaskName('copy', 'copy with password <x>')).toBe('copy with password <x>')
  })
})

it('names a download after its link', () => {
  const title = (url: string) => taskTitle({ kind: 'download', url, dst: '/d' })
  expect(title('magnet:?xt=urn:btih:9f3c5d0e&dn=Big.Buck.Bunny.2160p')).toBe('Big.Buck.Bunny.2160p')
  expect(title('magnet:?xt=urn:btih:9f3c5d0e&dn=%E5%A4%A7%E7%89%87+2160p&tr=udp%3A%2F%2Ft')).toBe('大片 2160p')
  expect(title('magnet:?xt=urn:btih:9f3c5d0e')).toBe('magnet:?xt=urn:btih:9f3c5d0e')
  expect(title('https://example.com/files/%E6%96%87%E4%BB%B6.zip?x=1')).toBe('文件.zip')
  expect(title('https://example.com/')).toBe('https://example.com/')
  expect(title('http://h/100%zz.bin')).toBe('100%zz.bin')
  expect(title('ftp://h/a.iso')).toBe('ftp://h/a.iso')
  expect(title('ed2k://|file|名字.iso|123|ABCD|/')).toBe('ed2k://|file|名字.iso|123|ABCD|/')
})

it('places a server path below the user’s base path', () => {
  expect(belowBase('/本地存储/下载', '/')).toBe('/本地存储/下载')
  expect(belowBase('/home/u/下载', '/home/u')).toBe('/下载')
  expect(belowBase('/home/u', '/home/u/')).toBe('/')
  expect(belowBase('/home/user2/x', '/home/u')).toBeNull()
  expect(belowBase('/other', '/home/u')).toBeNull()
})
