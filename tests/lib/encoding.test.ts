import { describe, expect, it } from 'vitest'
import { decodeBytes, ENCODINGS } from '~/lib/encoding'

const enc = (a: number[]) => new Uint8Array(a).buffer

describe('decodeBytes', () => {
  it('reads valid UTF-8 as UTF-8', () => {
    expect(decodeBytes(new TextEncoder().encode('你好').buffer)).toEqual({ text: '你好', encoding: 'utf-8' })
  })

  it('falls back to GB18030 when the bytes are not valid UTF-8', () => {
    expect(decodeBytes(enc([0xd6, 0xd0, 0xce, 0xc4]))).toEqual({ text: '中文', encoding: 'gb18030' })
  })

  it('reads a UTF-16LE byte order mark as UTF-16LE, without the mark', () => {
    expect(decodeBytes(enc([0xff, 0xfe, 0x2d, 0x4e]))).toEqual({ text: '中', encoding: 'utf-16le' })
  })

  it('drops a UTF-8 byte order mark', () => {
    expect(decodeBytes(enc([0xef, 0xbb, 0xbf, 0x61]))).toEqual({ text: 'a', encoding: 'utf-8' })
  })

  it('uses the encoding it is given', () => {
    expect(decodeBytes(enc([0xd6, 0xd0]), 'big5').encoding).toBe('big5')
    expect(decodeBytes(enc([0xa4, 0xa4, 0xa4, 0xe5]), 'big5')).toEqual({ text: '中文', encoding: 'big5' })
    expect(decodeBytes(enc([0x93, 0xfa, 0x96, 0x7b]), 'shift_jis')).toEqual({ text: '日本', encoding: 'shift_jis' })
    // A forced UTF-8 read of GBK bytes shows replacement characters instead of failing.
    expect(decodeBytes(enc([0xd6, 0xd0]), 'utf-8')).toEqual({ text: '��', encoding: 'utf-8' })
  })

  it('offers the encodings of the viewer menu, each one the browser can decode', () => {
    expect(ENCODINGS.map((e) => e.value)).toEqual(['utf-8', 'gb18030', 'big5', 'shift_jis', 'utf-16le'])
    for (const e of ENCODINGS) expect(decodeBytes(enc([0x61]), e.value).encoding).toBe(e.value)
  })
})
