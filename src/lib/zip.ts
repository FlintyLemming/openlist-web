export interface ZipInput {
  name: string
  size: number
  modified?: Date
  dir?: boolean
  open?: () => Promise<ReadableStream<Uint8Array>>
}

export type ZipErrorCode = 'missing_opener' | 'entry_too_large'

/** Typed ZIP writer error so UI callers can localize user-facing failures without parsing messages. */
export class ZipError extends Error {
  override name = 'ZipError'
  constructor(
    readonly code: ZipErrorCode,
    readonly entryName: string,
  ) {
    super(code === 'missing_opener' ? `Missing stream opener for ${entryName}` : `ZIP entry exceeds 4 GiB without ZIP64: ${entryName}`)
  }
}

const MAX16 = 0xffff
const MAX32 = 0xffffffff
const MAX32N = BigInt(MAX32)
const enc = new TextEncoder()

const CRC_TABLE = new Uint32Array(256)
for (let i = 0; i < 256; i++) {
  let c = i
  for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[i] = c >>> 0
}

/** IEEE 802.3 CRC-32; pass the previous chunk's return value as `crc` to compute incrementally. */
export function crc32(data: Uint8Array, crc = 0): number {
  let c = (crc ^ 0xffffffff) >>> 0
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Local-time MS-DOS date/time fields; years outside 1980–2107 are clamped. */
export function dosDateTime(d: Date): { date: number; time: number } {
  if (Number.isNaN(d.getTime()) || d.getFullYear() < 1980) return { date: (1 << 5) | 1, time: 0 }
  if (d.getFullYear() > 2107) {
    return { date: ((2107 - 1980) << 9) | (12 << 5) | 31, time: (23 << 11) | (59 << 5) | 29 }
  }
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)
  return { date, time }
}

function localHeader(nameBytes: Uint8Array, flags: number, time: number, date: number, zip64: boolean): Uint8Array {
  const extraLen = zip64 ? 20 : 0
  const buf = new Uint8Array(30 + nameBytes.length + extraLen)
  const dv = new DataView(buf.buffer)
  dv.setUint32(0, 0x04034b50, true)
  dv.setUint16(4, zip64 ? 45 : 20, true)
  dv.setUint16(6, flags, true)
  dv.setUint16(8, 0, true)
  dv.setUint16(10, time, true)
  dv.setUint16(12, date, true)
  dv.setUint32(14, 0, true)
  dv.setUint32(18, zip64 ? MAX32 : 0, true)
  dv.setUint32(22, zip64 ? MAX32 : 0, true)
  dv.setUint16(26, nameBytes.length, true)
  dv.setUint16(28, extraLen, true)
  buf.set(nameBytes, 30)
  if (zip64) {
    const ex = 30 + nameBytes.length
    dv.setUint16(ex, 0x0001, true)
    dv.setUint16(ex + 2, 16, true)
    dv.setBigUint64(ex + 4, 0n, true)
    dv.setBigUint64(ex + 12, 0n, true)
  }
  return buf
}

function dataDescriptor(crc: number, size: number, zip64: boolean): Uint8Array {
  const buf = new Uint8Array(zip64 ? 24 : 16)
  const dv = new DataView(buf.buffer)
  dv.setUint32(0, 0x08074b50, true)
  dv.setUint32(4, crc, true)
  if (zip64) {
    const s = BigInt(size)
    dv.setBigUint64(8, s, true)
    dv.setBigUint64(16, s, true)
  } else {
    dv.setUint32(8, size, true)
    dv.setUint32(12, size, true)
  }
  return buf
}

function centralHeader(e: {
  nameBytes: Uint8Array
  flags: number
  time: number
  date: number
  crc: number
  size: number
  offset: bigint
  dir: boolean
  entryZip64: boolean
  forceZip64: boolean
}): Uint8Array {
  const needSize = e.forceZip64 || e.size >= MAX32
  const needOff = e.forceZip64 || e.offset >= MAX32N
  const payload = (needSize ? 16 : 0) + (needOff ? 8 : 0)
  const extraLen = payload > 0 ? 4 + payload : 0
  const buf = new Uint8Array(46 + e.nameBytes.length + extraLen)
  const dv = new DataView(buf.buffer)
  dv.setUint32(0, 0x02014b50, true)
  dv.setUint16(4, 0x002d, true)
  dv.setUint16(6, e.entryZip64 || payload > 0 ? 45 : 20, true)
  dv.setUint16(8, e.flags, true)
  dv.setUint16(10, 0, true)
  dv.setUint16(12, e.time, true)
  dv.setUint16(14, e.date, true)
  dv.setUint32(16, e.crc, true)
  dv.setUint32(20, needSize ? MAX32 : e.size, true)
  dv.setUint32(24, needSize ? MAX32 : e.size, true)
  dv.setUint16(28, e.nameBytes.length, true)
  dv.setUint16(30, extraLen, true)
  dv.setUint32(38, e.dir ? 0x10 : 0, true)
  dv.setUint32(42, needOff ? MAX32 : Number(e.offset), true)
  buf.set(e.nameBytes, 46)
  if (payload > 0) {
    let p = 46 + e.nameBytes.length
    dv.setUint16(p, 0x0001, true)
    dv.setUint16(p + 2, payload, true)
    p += 4
    if (needSize) {
      const s = BigInt(e.size)
      dv.setBigUint64(p, s, true)
      dv.setBigUint64(p + 8, s, true)
      p += 16
    }
    if (needOff) dv.setBigUint64(p, e.offset, true)
  }
  return buf
}

function endRecords(count: number, cdSize: bigint, cdOffset: bigint, forceZip64: boolean): Uint8Array {
  const overCount = forceZip64 || count >= MAX16
  const overSize = forceZip64 || cdSize >= MAX32N
  const overOff = forceZip64 || cdOffset >= MAX32N
  const needZ64 = overCount || overSize || overOff
  const buf = new Uint8Array(needZ64 ? 98 : 22)
  const dv = new DataView(buf.buffer)
  let p = 0
  if (needZ64) {
    dv.setUint32(0, 0x06064b50, true)
    dv.setBigUint64(4, 44n, true)
    dv.setUint16(12, 0x002d, true)
    dv.setUint16(14, 45, true)
    dv.setBigUint64(24, BigInt(count), true)
    dv.setBigUint64(32, BigInt(count), true)
    dv.setBigUint64(40, cdSize, true)
    dv.setBigUint64(48, cdOffset, true)
    dv.setUint32(56, 0x07064b50, true)
    dv.setBigUint64(64, cdOffset + cdSize, true)
    dv.setUint32(72, 1, true)
    p = 76
  }
  dv.setUint32(p, 0x06054b50, true)
  dv.setUint16(p + 8, overCount ? MAX16 : count, true)
  dv.setUint16(p + 10, overCount ? MAX16 : count, true)
  dv.setUint32(p + 12, overSize ? MAX32 : Number(cdSize), true)
  dv.setUint32(p + 16, overOff ? MAX32 : Number(cdOffset), true)
  return buf
}

/** Streams a stored (method 0) UTF-8 ZIP / ZIP64 archive on demand with pull-based backpressure (spec §8.10). */
export function zipStream(
  inputs: Iterable<ZipInput> | AsyncIterable<ZipInput>,
  o?: { forceZip64?: boolean; onFile?: (name: string, index: number) => void; onBytes?: (n: number) => void },
): ReadableStream<Uint8Array> {
  const forceZip64 = Boolean(o?.forceZip64)
  let activeReader: ReadableStreamDefaultReader<Uint8Array> | null = null

  async function* generate(): AsyncGenerator<Uint8Array, void, void> {
    const cds: Uint8Array[] = []
    let offset = 0n
    let index = 0

    for await (const input of inputs) {
      const dir = Boolean(input.dir)
      const name = dir && !input.name.endsWith('/') ? `${input.name}/` : input.name
      o?.onFile?.(name, index++)
      const nameBytes = enc.encode(name)
      const entryZip64 = forceZip64 || input.size >= MAX32
      const flags = dir ? 0x0800 : 0x0808
      const when = input.modified && !Number.isNaN(input.modified.getTime()) ? input.modified : new Date()
      const { date, time } = dosDateTime(when)
      const localOffset = offset

      const lh = localHeader(nameBytes, flags, time, date, entryZip64)
      offset += BigInt(lh.byteLength)
      yield lh

      let crc = 0
      let written = 0
      if (!dir) {
        if (!input.open) throw new ZipError('missing_opener', name)
        const stream = await input.open()
        const reader = stream.getReader()
        activeReader = reader
        try {
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            if (!value.byteLength) continue
            crc = crc32(value, crc)
            written += value.byteLength
            if (!entryZip64 && written >= MAX32) throw new ZipError('entry_too_large', name)
            offset += BigInt(value.byteLength)
            o?.onBytes?.(value.byteLength)
            yield value
          }
        } finally {
          if (activeReader === reader) activeReader = null
          reader.releaseLock()
        }
        const dd = dataDescriptor(crc, written, entryZip64)
        offset += BigInt(dd.byteLength)
        yield dd
      }

      cds.push(centralHeader({ nameBytes, flags, time, date, crc, size: written, offset: localOffset, dir, entryZip64, forceZip64 }))
    }

    const cdOffset = offset
    let cdSize = 0n
    for (const cd of cds) {
      cdSize += BigInt(cd.byteLength)
      yield cd
    }
    yield endRecords(cds.length, cdSize, cdOffset, forceZip64)
  }

  const gen = generate()
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await gen.next()
        if (done) controller.close()
        else controller.enqueue(value)
      } catch (e) {
        controller.error(e)
      }
    },
    async cancel(reason) {
      await activeReader?.cancel(reason).catch(() => {})
      await gen.return().catch(() => {})
    },
  })
}
