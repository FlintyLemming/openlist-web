export interface ZipEntry {
  name: string
  flags: number
  method: number
  crc: number
  dosDate: number
  dosTime: number
  data: Uint8Array
  zip64: boolean
}

const SIG_LFH = 0x04034b50
const SIG_CDFH = 0x02014b50
const SIG_EOCD = 0x06054b50
const SIG_Z64_EOCD = 0x06064b50
const SIG_Z64_LOC = 0x07064b50
const MAX16 = 0xffff
const MAX32 = 0xffffffff
const dec = new TextDecoder()

/** Independent ZIP / ZIP64 reader for tests: locates EOCD (or ZIP64 EOCD) and reads entries via the central directory. */
export function readZip(buf: Uint8Array): ZipEntry[] {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let eocd = -1
  const minPos = Math.max(0, buf.byteLength - 22 - MAX16)
  for (let i = buf.byteLength - 22; i >= minPos; i--) {
    if (dv.getUint32(i, true) === SIG_EOCD && i + 22 + dv.getUint16(i + 20, true) === buf.byteLength) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('EOCD not found')

  let count = dv.getUint16(eocd + 10, true)
  let cdSize = dv.getUint32(eocd + 12, true)
  let cdOff = dv.getUint32(eocd + 16, true)
  if (count === MAX16 || cdSize === MAX32 || cdOff === MAX32) {
    const loc = eocd - 20
    if (loc < 0 || dv.getUint32(loc, true) !== SIG_Z64_LOC) throw new Error('ZIP64 locator not found')
    const z64 = Number(dv.getBigUint64(loc + 8, true))
    if (dv.getUint32(z64, true) !== SIG_Z64_EOCD) throw new Error('ZIP64 EOCD not found')
    if (count === MAX16) count = Number(dv.getBigUint64(z64 + 32, true))
    if (cdSize === MAX32) cdSize = Number(dv.getBigUint64(z64 + 40, true))
    if (cdOff === MAX32) cdOff = Number(dv.getBigUint64(z64 + 48, true))
  }

  const out: ZipEntry[] = []
  let pos = cdOff
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(pos, true) !== SIG_CDFH) throw new Error(`Bad CDFH signature at ${pos}`)
    const flags = dv.getUint16(pos + 8, true)
    const method = dv.getUint16(pos + 10, true)
    const dosTime = dv.getUint16(pos + 12, true)
    const dosDate = dv.getUint16(pos + 14, true)
    const crc = dv.getUint32(pos + 16, true)
    let compSize = dv.getUint32(pos + 20, true)
    let uncompSize = dv.getUint32(pos + 24, true)
    const nameLen = dv.getUint16(pos + 28, true)
    const extraLen = dv.getUint16(pos + 30, true)
    const commentLen = dv.getUint16(pos + 32, true)
    let lhOff = dv.getUint32(pos + 42, true)

    const nameStart = pos + 46
    const name = dec.decode(buf.subarray(nameStart, nameStart + nameLen))
    let zip64 = false
    let ex = nameStart + nameLen
    const exEnd = ex + extraLen
    while (ex + 4 <= exEnd) {
      const id = dv.getUint16(ex, true)
      const len = dv.getUint16(ex + 2, true)
      let p = ex + 4
      if (id === 0x0001) {
        zip64 = true
        if (uncompSize === MAX32) { uncompSize = Number(dv.getBigUint64(p, true)); p += 8 }
        if (compSize === MAX32) { compSize = Number(dv.getBigUint64(p, true)); p += 8 }
        if (lhOff === MAX32) { lhOff = Number(dv.getBigUint64(p, true)); p += 8 }
      }
      ex += 4 + len
    }

    if (dv.getUint32(lhOff, true) !== SIG_LFH) throw new Error(`Bad LFH signature at ${lhOff}`)
    const dataStart = lhOff + 30 + dv.getUint16(lhOff + 26, true) + dv.getUint16(lhOff + 28, true)
    const data = buf.subarray(dataStart, dataStart + compSize)
    out.push({ name, flags, method, crc, dosDate, dosTime, data, zip64 })
    pos = exEnd + commentLen
  }
  if (pos !== cdOff + cdSize) throw new Error(`Central directory size mismatch: ${pos - cdOff} !== ${cdSize}`)
  return out
}
