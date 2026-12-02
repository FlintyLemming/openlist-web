// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32 as nodeCrc } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { crc32, dosDateTime, ZipError, zipStream, type ZipInput } from '~/lib/zip'
import { readZip } from './zip-reader'

const enc = (s: string) => new TextEncoder().encode(s)

function bytes(n: number, seed = 1) {
  const b = new Uint8Array(n)
  let x = seed
  for (let i = 0; i < n; i++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0
    b[i] = x >>> 24
  }
  return b
}

const streamOf = (b: Uint8Array, chunk = 64 * 1024) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < b.length; i += chunk) c.enqueue(b.slice(i, i + chunk))
      c.close()
    },
  })

const collect = async (s: ReadableStream<Uint8Array>) => {
  const parts: Uint8Array[] = []
  for await (const p of s) parts.push(p)
  return Buffer.concat(parts)
}

const big = bytes(300_000)
const inputs = (): ZipInput[] => [
  { name: 'a.txt', size: 5, modified: new Date(2024, 10, 2, 20, 55, 10), open: async () => streamOf(enc('hello')) },
  { name: '子目录/b.bin', size: big.length, open: async () => streamOf(big) },
  { name: '空/', size: 0, dir: true },
  { name: 'emoji 🎬.txt', size: 0, open: async () => streamOf(new Uint8Array()) },
]

describe('zip writer', () => {
  it('crc32 (running too) and DOS times', () => {
    expect(crc32(enc('123456789'))).toBe(0xcbf43926)
    expect(crc32(enc('6789'), crc32(enc('12345')))).toBe(0xcbf43926)
    expect(dosDateTime(new Date(2024, 10, 2, 20, 55, 10))).toEqual({ date: 22882, time: 42725 })
    expect(dosDateTime(new Date(1970, 0, 1))).toEqual({ date: 33, time: 0 }) // clamped to 1980-01-01
  })

  for (const forceZip64 of [false, true]) {
    it(`writes a stored zip another reader opens (zip64: ${forceZip64})`, async () => {
      const es = readZip(await collect(zipStream(inputs(), { forceZip64 })))
      expect(es.map((e) => e.name)).toEqual(['a.txt', '子目录/b.bin', '空/', 'emoji 🎬.txt'])
      for (const e of es) {
        expect(e.flags & 0x0800).toBe(0x0800)
        expect(e.method).toBe(0)
        expect(e.crc).toBe(nodeCrc(e.data))
      }
      expect(Buffer.from(es[1]!.data).equals(Buffer.from(big))).toBe(true)
      expect(es[0]!.dosDate).toBe(22882)
      expect(es.every((e) => e.zip64 === forceZip64)).toBe(true)
    })
  }

  it.runIf(spawnSync('unzip', ['-v']).status === 0)('unzip -t accepts both archives', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'olw-zip-'))
    try {
      for (const forceZip64 of [false, true]) {
        const f = join(dir, `t${forceZip64}.zip`)
        writeFileSync(f, await collect(zipStream(inputs(), { forceZip64 })))
        expect(spawnSync('unzip', ['-t', f]).status).toBe(0)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('a source that fails aborts the whole archive', async () => {
    const bad: ZipInput[] = [inputs()[0]!, { name: 'x', size: 3, open: async () => { throw new Error('HTTP 403') } }]
    await expect(collect(zipStream(bad))).rejects.toThrow('HTTP 403')
  })

  it('throws a typed ZipError when a non-dir entry has no opener', async () => {
    const bad: ZipInput[] = [{ name: 'dir/missing.txt', size: 3 }]
    const err = await collect(zipStream(bad)).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ZipError)
    expect((err as ZipError).code).toBe('missing_opener')
    expect((err as ZipError).entryName).toBe('dir/missing.txt')
  })

  it('reports files and bytes as they go', async () => {
    const files: string[] = []
    let n = 0
    await collect(zipStream(inputs(), { onFile: (name) => files.push(name), onBytes: (b) => (n += b) }))
    expect(files).toEqual(['a.txt', '子目录/b.bin', '空/', 'emoji 🎬.txt'])
    expect(n).toBe(300_005)
  })
})
