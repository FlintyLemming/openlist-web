import { describe, expect, it } from 'vitest'
import { fileKind, typeLabel } from '~/lib/filetype'

const zh: Record<string, string> = {
  'type.video': '视频', 'type.folder': '文件夹', 'type.file': '文件', 'type.doc': '文档', 'type.archive': '压缩文件',
  'type.image': '图片', 'type.audio': '音频', 'type.pdf': '文档', 'type.text': '文件',
}
const zhT = (k: string) => zh[k] ?? k

describe('filetype', () => {
  it('fileKind', () => {
    expect(fileKind({ is_dir: true, type: 1, name: 'x' })).toBe('folder')
    expect(fileKind({ is_dir: false, type: 2, name: 'a.mkv' })).toBe('video')
    expect(fileKind({ is_dir: false, type: 3, name: 'a.flac' })).toBe('audio')
    expect(fileKind({ is_dir: false, type: 5, name: 'a.png' })).toBe('image')
    expect(fileKind({ is_dir: false, type: 0, name: 'a.7z' })).toBe('archive')
    expect(fileKind({ is_dir: false, type: 0, name: 'a.iso' })).toBe('archive')
    expect(fileKind({ is_dir: false, type: 0, name: 'a.PDF' })).toBe('pdf')
    expect(fileKind({ is_dir: false, type: 4, name: 'README.md' })).toBe('doc')
    expect(fileKind({ is_dir: false, type: 0, name: 'tvshow.nfo' })).toBe('text')
    expect(fileKind({ is_dir: false, type: 4, name: 'weird' })).toBe('text')
    expect(fileKind({ is_dir: false, type: 0, name: 'a.bin' })).toBe('other')
  })
  it('typeLabel', () => {
    expect(typeLabel({ is_dir: true, type: 1, name: 'x' }, zhT)).toBe('文件夹')
    expect(typeLabel({ is_dir: false, type: 2, name: 'a.mkv' }, zhT)).toBe('MKV 视频')
    expect(typeLabel({ is_dir: false, type: 4, name: 'README.md' }, zhT)).toBe('Markdown 文档')
    expect(typeLabel({ is_dir: false, type: 0, name: 'Makefile' }, zhT)).toBe('文件')
    expect(typeLabel({ is_dir: false, type: 0, name: 'a.bin' }, zhT)).toBe('BIN 文件')
  })
})
