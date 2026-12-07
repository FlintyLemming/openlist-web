import { beforeEach, describe, expect, it, vi } from 'vitest'

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  request: vi.fn(),
}))
vi.mock('~/api/http', () => ({
  get: (...a: unknown[]) => http.get(...a),
  post: (...a: unknown[]) => http.post(...a),
  request: (...a: unknown[]) => http.request(...a),
}))

import {
  archiveInnerUrl,
  ArchivePasswordError,
  fsArchiveExtensions,
  fsArchiveList,
  fsArchiveMeta,
  indexArchiveTree,
  isNoSeekArchiveUrl,
  joinInnerPath,
  normalizeInnerPath,
  resetArchiveExtensionsCache,
} from '~/api/archive'
import { fsDecompress } from '~/api/fs'
import { appConfig } from '~/config'
import { setLocale } from '~/i18n'
import { isArchivePreviewable } from '~/lib/filetype'
import { ensureArchiveDict, ta, type ArchiveKey } from '~/pages/viewer/archive/dict'
import { enArchive } from '~/pages/viewer/archive/en'
import { zhArchive } from '~/pages/viewer/archive/zh-CN'
import { viewKindOf } from '~/pages/viewer/kind'

beforeEach(() => {
  vi.clearAllMocks()
  resetArchiveExtensionsCache()
})

describe('fsArchiveExtensions', () => {
  it('fetches /public/archive_extensions anonymously and caches the result', async () => {
    http.get.mockResolvedValue({ code: 200, message: 'success', data: ['.zip', '.tar.gz', '.7z'] })
    await expect(fsArchiveExtensions()).resolves.toEqual(['.zip', '.tar.gz', '.7z'])
    await expect(fsArchiveExtensions()).resolves.toEqual(['.zip', '.tar.gz', '.7z'])
    expect(http.get).toHaveBeenCalledTimes(1)
    expect(http.get).toHaveBeenCalledWith('/public/archive_extensions', { anonymous: true, skipAuthRedirect: true })
  })

  it('caches an empty list on 404 (pre-v3.42 backend) and does not cache transient failures', async () => {
    http.get.mockResolvedValueOnce({ code: 500, message: 'boom', data: null })
    await expect(fsArchiveExtensions()).resolves.toBeNull()
    http.get.mockResolvedValueOnce({ code: 404, message: 'not found', data: null })
    await expect(fsArchiveExtensions()).resolves.toEqual([])
    await expect(fsArchiveExtensions()).resolves.toEqual([])
    expect(http.get).toHaveBeenCalledTimes(2)
  })
})

describe('fsArchiveMeta and fsArchiveList', () => {
  it('sends expected request payloads, options, and throws ArchivePasswordError on code 202', async () => {
    const ac = new AbortController()
    http.post.mockResolvedValueOnce({ code: 200, message: 'success', data: { comment: '', encrypted: false, content: [], raw_url: '/ae/a.zip', sign: 's' } })
    await fsArchiveMeta('/dir/a.zip', 'dpw', 'apw', true, { signal: ac.signal, anonymous: true })
    expect(http.post).toHaveBeenLastCalledWith(
      '/fs/archive/meta',
      { path: '/dir/a.zip', password: 'dpw', archive_pass: 'apw', refresh: true },
      { signal: ac.signal, anonymous: true },
    )

    http.post.mockResolvedValueOnce({ code: 202, message: 'wrong password', data: null })
    await expect(fsArchiveMeta('/dir/a.zip', '', 'bad', false)).rejects.toBeInstanceOf(ArchivePasswordError)

    http.post.mockResolvedValueOnce({ code: 200, message: 'success', data: { content: [], total: 0 } })
    await fsArchiveList('/dir/a.zip', 'dpw', 'apw', 'sub\\..\\docs', false, { signal: ac.signal })
    expect(http.post).toHaveBeenLastCalledWith(
      '/fs/archive/list',
      { path: '/dir/a.zip', password: 'dpw', archive_pass: 'apw', inner_path: '/docs', page: 1, per_page: 0, refresh: false },
      { signal: ac.signal },
    )

    http.post.mockResolvedValueOnce({ code: 202, message: 'need password', data: null })
    await expect(fsArchiveList('/dir/a.zip', '', '', '/', false)).rejects.toBeInstanceOf(ArchivePasswordError)
  })
})

describe('archiveInnerUrl and isNoSeekArchiveUrl', () => {
  it('respects /ae, /ad, and /sad raw_url, sets inner/sign/pass, and rewrites /ad -> /ap in proxy mode', () => {
    const ae = archiveInnerUrl('http://localhost:3000/ae/dir/a.zip', 'archSign', '/docs/a b.txt', 'pw')
    expect(ae).toBe('http://localhost:3000/ae/dir/a.zip?inner=%2Fdocs%2Fa+b.txt&sign=archSign&pass=pw')
    expect(isNoSeekArchiveUrl(ae)).toBe(true)

    const adDirect = archiveInnerUrl('http://localhost:3000/ad/dir/a.zip', 'archSign', '/readme.md', '', { mode: 'direct' })
    expect(adDirect).toBe('http://localhost:3000/ad/dir/a.zip?inner=%2Freadme.md&sign=archSign')
    expect(isNoSeekArchiveUrl(adDirect)).toBe(false)

    const adProxy = archiveInnerUrl('http://localhost:3000/ad/dir/a.zip', 'archSign', '/readme.md', '', { mode: 'proxy' })
    expect(adProxy).toBe('http://localhost:3000/ap/dir/a.zip?inner=%2Freadme.md&sign=archSign')
    expect(isNoSeekArchiveUrl(adProxy)).toBe(false)

    // Does not corrupt a folder literally named /ad/ under /ae/
    const aeWithAdFolder = archiveInnerUrl('http://localhost:3000/ae/ad/a.zip', 's', '/a.txt', '', { mode: 'proxy' })
    expect(aeWithAdFolder).toContain('/ae/ad/a.zip')

    // Preserves share pwd on /sad
    const sad = archiveInnerUrl('http://localhost:3000/sad/SID123/a.zip?pwd=code1', '', '/pic.png', 'p1')
    expect(sad).toBe('http://localhost:3000/sad/SID123/a.zip?pwd=code1&inner=%2Fpic.png&pass=p1')
    expect(isNoSeekArchiveUrl(sad)).toBe(true)

    // Adds sharePwd if missing from /sad raw_url
    const sad2 = archiveInnerUrl('/sad/SID123', '', '/pic.png', '', { sharePwd: 'c2' })
    expect(sad2).toBe(`${location.origin}/sad/SID123?inner=%2Fpic.png&pwd=c2`)
    expect(isNoSeekArchiveUrl(sad2)).toBe(true)
  })

  it('preserves subpath apiBase, handles relative apiBase, enforces /a vs /ae boundary, and guards malformed URLs', () => {
    const prevBase = appConfig.apiBase
    try {
      // Subpath absolute apiBase: preserves /alist on root-relative URLs without double-prefixing
      appConfig.apiBase = 'https://host.example/alist'
      expect(archiveInnerUrl('/ae/dir/a.zip', 's1', '/note.txt')).toBe(
        'https://host.example/alist/ae/dir/a.zip?inner=%2Fnote.txt&sign=s1',
      )
      expect(archiveInnerUrl('/alist/ae/dir/a.zip', 's1', '/note.txt')).toBe(
        'https://host.example/alist/ae/dir/a.zip?inner=%2Fnote.txt&sign=s1',
      )
      expect(archiveInnerUrl('/ad/dir/a.zip', 's1', '/note.txt', '', { mode: 'proxy' })).toBe(
        'https://host.example/alist/ap/dir/a.zip?inner=%2Fnote.txt&sign=s1',
      )
      expect(archiveInnerUrl('/sad/SID123', '', '/pic.png', '', { sharePwd: 'pw' })).toBe(
        'https://host.example/alist/sad/SID123?inner=%2Fpic.png&pwd=pw',
      )
      expect(isNoSeekArchiveUrl('/ae/dir/a.zip')).toBe(true)
      expect(isNoSeekArchiveUrl('/sad/SID123')).toBe(true)
      expect(isNoSeekArchiveUrl('/ad/dir/a.zip')).toBe(false)

      // Relative apiBase (e.g. resolveConfig({ api: '/alist' })): resolves against location.origin without throwing
      appConfig.apiBase = '/alist'
      expect(archiveInnerUrl('/ae/dir/a.zip', 's2', '/a.txt')).toBe(
        `${location.origin}/alist/ae/dir/a.zip?inner=%2Fa.txt&sign=s2`,
      )
      expect(archiveInnerUrl('/ad/dir/a.zip', 's2', '/a.txt', '', { mode: 'proxy' })).toBe(
        `${location.origin}/alist/ap/dir/a.zip?inner=%2Fa.txt&sign=s2`,
      )
      expect(isNoSeekArchiveUrl('/ae/dir/a.zip')).toBe(true)
      expect(isNoSeekArchiveUrl('/ad/dir/a.zip')).toBe(false)

      // Prefix boundary: /a must NOT falsely strip /a from /ae/...
      appConfig.apiBase = 'https://host.example/a'
      expect(isNoSeekArchiveUrl('https://host.example/ae/x.zip')).toBe(true)
      expect(archiveInnerUrl('/ae/x.zip', 's3', '/f.txt')).toBe(
        'https://host.example/a/ae/x.zip?inner=%2Ff.txt&sign=s3',
      )
      expect(isNoSeekArchiveUrl('/ae/x.zip')).toBe(true)

      // Malformed URLs do not throw
      expect(archiveInnerUrl('http://[bad', 's', '/a.txt')).toBe('')
      expect(isNoSeekArchiveUrl('http://[bad')).toBe(false)
    } finally {
      appConfig.apiBase = prevBase
    }
  })
})

describe('inner path safety and Map tree indexing', () => {
  it('neutralizes traversal, backslashes, and NUL bytes', () => {
    expect(normalizeInnerPath('')).toBe('/')
    expect(normalizeInnerPath('../../etc/passwd')).toBe('/etc/passwd')
    expect(normalizeInnerPath('docs\\sub\\..\\a\0.txt')).toBe('/docs/a.txt')
    expect(joinInnerPath('/docs', '..\\secret.txt')).toBe('/secret.txt')
  })

  it('indexes recursive trees safely with Map (immune to __proto__ / constructor) and marks null children unloaded', () => {
    expect(indexArchiveTree(null).size).toBe(0)

    const map = indexArchiveTree([
      {
        name: '__proto__',
        size: 0,
        is_dir: true,
        children: [{ name: 'constructor', size: 12, is_dir: false, type: 4 }],
      },
      { name: 'lazy-tar-dir', size: 0, is_dir: true, children: null },
      { name: '../evil.txt', size: 7, is_dir: false, type: 4 },
    ])

    expect(({} as Record<string, unknown>).constructor).toBe(Object)
    expect(map.get('/')?.loaded).toBe(true)
    expect(map.get('/')?.objs.map((o) => o.name)).toEqual(['__proto__', 'lazy-tar-dir', 'evil.txt'])
    expect(map.get('/__proto__')?.loaded).toBe(true)
    expect(map.get('/__proto__')?.objs[0]?.name).toBe('constructor')
    expect(map.get('/lazy-tar-dir')?.loaded).toBe(false)
  })
})

describe('isArchivePreviewable, viewKindOf, and fsDecompress selective inner_path', () => {
  it('matches compound and multipart archive names while excluding .dmg', () => {
    for (const n of ['a.zip', 'a.TAR.GZ', 'a.tar.xz', 'a.tar.zst', 'a.zip.001', 'a.7z.001', 'a.part1.rar', 'photo.livp', 'disk.iso']) {
      expect(isArchivePreviewable(n)).toBe(true)
    }
    for (const n of ['disk.dmg', 'notes.txt', '.zip', 'plain']) {
      expect(isArchivePreviewable(n)).toBe(false)
    }
    expect(isArchivePreviewable('custom.pak', ['.pak'])).toBe(true)
    expect(isArchivePreviewable('a.zip', ['.pak'])).toBe(false)
  })

  it('routes permitted non-nested archives to archive view and blocks nested archives', () => {
    const zip = { name: 'a.zip', type: 0 }
    expect(viewKindOf(zip, [], { canArchive: true })).toBe('archive')
    expect(viewKindOf(zip, [], { canArchive: false })).toBe('none')
    expect(viewKindOf(zip, [], { canArchive: true, inArchive: true })).toBe('none')
    expect(viewKindOf({ name: 'a.dmg', type: 0 }, [], { canArchive: true })).toBe('none')
  })

  it('fsDecompress passes selective innerPath and cacheFull: false when provided', async () => {
    http.request.mockResolvedValue({ code: 200, message: 'success', data: null })
    await fsDecompress({
      srcDir: '/a',
      dstDir: '/out',
      names: ['bundle.zip'],
      archivePass: 'pw',
      innerPath: '/docs/readme.md',
      cacheFull: false,
      putIntoNewDir: false,
      overwrite: true,
    })
    expect(http.request).toHaveBeenCalledWith('POST', '/fs/archive/decompress', {
      body: {
        src_dir: '/a',
        dst_dir: '/out',
        name: ['bundle.zip'],
        archive_pass: 'pw',
        inner_path: '/docs/readme.md',
        cache_full: false,
        put_into_new_dir: false,
        overwrite: true,
      },
    })
  })
})

describe('archive lazy i18n dict', () => {
  it('keeps zhArchive and enArchive keys identical and resolves plurals cleanly in both locales', async () => {
    expect(Object.keys(enArchive).sort()).toEqual(Object.keys(zhArchive).sort())
    const keys = Object.keys(zhArchive) as ArchiveKey[]
    for (const l of ['zh-CN', 'en'] as const) {
      await ensureArchiveDict(l)
      await setLocale(l)
      for (const k of keys) {
        for (const n of [0, 1, 2]) {
          expect(ta(k, { n }), `${l} ${k} n=${n}`).not.toMatch(/\{\w+\|/)
        }
      }
    }
    await setLocale('en')
    expect(ta('archive.count', { n: 1 })).toBe('1 item')
    expect(ta('archive.count', { n: 3 })).toBe('3 items')
    await setLocale('zh-CN')
  })
})
