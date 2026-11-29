import { describe, expect, it } from 'vitest'
import { filesFromDrop, filesFromInput } from '~/pages/files/upload/pick'

const fileEntry = (name: string) =>
  ({ isFile: true, isDirectory: false, name, file: (ok: (f: File) => void) => ok(new File(['x'], name)) }) as unknown as FileSystemEntry

/** A folder whose reader hands out `batches` one per `readEntries` call, then an empty array. */
const dirEntry = (name: string, batches: FileSystemEntry[][]) =>
  ({
    isFile: false,
    isDirectory: true,
    name,
    createReader: () => {
      let i = 0
      return { readEntries: (ok: (e: FileSystemEntry[]) => void) => ok(batches[i++] ?? []) }
    },
  }) as unknown as FileSystemEntry

const item = (e: FileSystemEntry | null) => ({ webkitGetAsEntry: () => e })

describe('filesFromDrop', () => {
  it('walks folders, calling readEntries until it returns nothing', async () => {
    const c = dirEntry('C', [[fileEntry('d.txt')]])
    const a = dirEntry('A', [[fileEntry('b.txt')], [c]])
    const got = await filesFromDrop([item(a)])
    expect(got.map((g) => g.relPath)).toEqual(['A/b.txt', 'A/C/d.txt'])
    expect(got.map((g) => g.file.name)).toEqual(['b.txt', 'd.txt'])
  })

  it('keeps loose files at the top level and skips items that are not files', async () => {
    const got = await filesFromDrop([item(fileEntry('x.txt')), item(null)])
    expect(got.map((g) => g.relPath)).toEqual(['x.txt'])
  })
})

describe('filesFromInput', () => {
  it('uses webkitRelativePath when the picker had a folder, else the name', () => {
    const inFolder = new File(['y'], 'y.txt')
    Object.defineProperty(inFolder, 'webkitRelativePath', { value: 'X/y.txt' })
    const loose = new File(['z'], 'z.txt')
    expect(filesFromInput([inFolder, loose]).map((g) => g.relPath)).toEqual(['X/y.txt', 'z.txt'])
  })
})
