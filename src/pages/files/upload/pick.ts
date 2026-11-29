export interface Picked {
  file: File
  /** Path below the folder it is uploaded to; folders keep their structure (`A/C/d.txt`). */
  relPath: string
}

/** Files from an `<input type=file>`: a folder pick (`webkitdirectory`) gives each file its path inside the folder. */
export function filesFromInput(list: FileList | File[]): Picked[] {
  return Array.from(list, (file) => ({ file, relPath: file.webkitRelativePath || file.name }))
}

const fileOf = (e: FileSystemFileEntry) => new Promise<File>((resolve, reject) => e.file(resolve, reject))
const batchOf = (r: FileSystemDirectoryReader) => new Promise<FileSystemEntry[]>((resolve, reject) => r.readEntries(resolve, reject))

async function walk(entry: FileSystemEntry, prefix: string, out: Picked[]): Promise<void> {
  if (entry.isFile) {
    out.push({ file: await fileOf(entry as FileSystemFileEntry), relPath: prefix + entry.name })
  } else if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader()
    // readEntries hands out a folder in batches (Chrome: 100 at a time) and signals the end with an empty one.
    for (;;) {
      const batch = await batchOf(reader)
      if (!batch.length) break
      for (const child of batch) await walk(child, `${prefix}${entry.name}/`, out)
    }
  }
}

/**
 * Files from a drop, folders walked recursively. The entries are taken before the first `await`: the browser empties
 * the drop's item list once the event handler returns.
 */
export async function filesFromDrop(items: DataTransferItemList | { webkitGetAsEntry(): FileSystemEntry | null }[]): Promise<Picked[]> {
  const entries = Array.from(items as ArrayLike<{ webkitGetAsEntry(): FileSystemEntry | null }>, (i) => i.webkitGetAsEntry()).filter(
    (e): e is FileSystemEntry => e !== null,
  )
  const out: Picked[] = []
  for (const e of entries) await walk(e, '', out)
  return out
}

/** Opens the browser's file (or folder) picker; resolves with nothing when it is dismissed. */
export function pickFiles(folder: boolean): Promise<Picked[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.webkitdirectory = folder
    input.hidden = true
    const done = (list: Picked[]) => {
      input.remove()
      resolve(list)
    }
    input.addEventListener('change', () => done(filesFromInput(input.files ?? [])), { once: true })
    input.addEventListener('cancel', () => done([]), { once: true })
    document.body.append(input)
    input.click()
  })
}
