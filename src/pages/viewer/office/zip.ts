/** Unpacked, a document may hold this many parts, this much in one part and this much in all. */
const MAX_PARTS = 5000
const MAX_PART = 64 * 1024 * 1024
const MAX_TOTAL = 256 * 1024 * 1024

/** The document would fill the tab's memory once unpacked. */
export class TooBig extends Error {}

/**
 * Refuses a document that unpacks to far more than its size says (a few KB can hold gigabytes), going by the ZIP
 * directory before anything is unpacked. Bytes that are not a ZIP pass: whoever reads them says what is wrong.
 */
export function checkUnpacked(bytes: ArrayBuffer): void {
  const v = new DataView(bytes)
  // The directory's end record: 22 bytes, then a comment of up to 64 KB.
  let end = v.byteLength - 22
  const stop = Math.max(0, end - 0xffff)
  while (end >= stop && v.getUint32(end, true) !== 0x06054b50) end--
  if (end < stop) return
  const parts = v.getUint16(end + 10, true)
  let at = v.getUint32(end + 16, true)
  if (parts > MAX_PARTS || at === 0xffffffff) throw new TooBig() // the latter: ZIP64, for archives above 4 GB
  let total = 0
  for (let i = 0; i < parts && at + 46 <= v.byteLength && v.getUint32(at, true) === 0x02014b50; i++) {
    const size = v.getUint32(at + 24, true)
    total += size
    if (size > MAX_PART || total > MAX_TOTAL) throw new TooBig()
    at += 46 + v.getUint16(at + 28, true) + v.getUint16(at + 30, true) + v.getUint16(at + 32, true)
  }
}
