/** Text encodings the viewer lets the user pick (spec §9.2); values are WHATWG labels. */
export const ENCODINGS = [
  { value: 'utf-8', label: 'UTF-8' },
  { value: 'gb18030', label: 'GB18030' },
  { value: 'big5', label: 'Big5' },
  { value: 'shift_jis', label: 'Shift_JIS' },
  { value: 'utf-16le', label: 'UTF-16LE' },
] as const

function decode(buf: ArrayBuffer, enc: string, fatal = false): { text: string; encoding: string } {
  const d = new TextDecoder(enc, { fatal })
  return { text: d.decode(buf), encoding: d.encoding }
}

/**
 * Decodes file bytes. With `enc` it reads them in that encoding; otherwise a UTF-16LE byte order mark wins, then a
 * strict UTF-8 read, and bytes that are not valid UTF-8 are read as GB18030 (which covers GBK and GB2312).
 */
export function decodeBytes(buf: ArrayBuffer, enc?: string): { text: string; encoding: string } {
  if (enc) return decode(buf, enc)
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength))
  if (head[0] === 0xff && head[1] === 0xfe) return decode(buf, 'utf-16le')
  try {
    return decode(buf, 'utf-8', true)
  } catch {
    return decode(buf, 'gb18030')
  }
}
