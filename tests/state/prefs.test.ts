import { afterEach, describe, expect, it, vi } from 'vitest'

/** The prefs module as a fresh start sees it with `raw` in olw.prefs. */
async function startWith(raw: string) {
  localStorage.setItem('olw.prefs', raw)
  vi.resetModules()
  return import('~/state/prefs')
}
afterEach(() => {
  localStorage.clear()
  vi.resetModules()
})

describe('saved view preferences that make no sense never stop the app from starting (T3 backlog)', () => {
  it.each(['null', '[]', '"list"', '5', 'true'])('olw.prefs = %s starts with the defaults', async (raw) => {
    const m = await startWith(raw)
    expect({ ...m.prefs, sort: { ...m.prefs.sort }, colWidths: { ...m.prefs.colWidths }, expanded: [...m.prefs.expanded] }).toEqual(m.defaultPrefs())
  })

  it('keeps each field that is right and puts back the default for each one that is not', async () => {
    const m = await startWith(
      JSON.stringify({
        rowHeight: 99, view: 'tiles', treeWidth: '300', treeCollapsed: true, showCreated: 'yes', mixFolders: 'yes', uploadOverwrite: true,
        uploadAsTask: 1, readmeCollapsed: null, expanded: ['/a', 3, '/b'], sort: { key: 'bogus', dir: 'desc' },
        colWidths: { size: 'wide', type: 200, modified: null },
      }),
    )
    const p = m.prefs
    expect([p.rowHeight, p.view, p.treeWidth, p.treeCollapsed, p.showCreated, p.mixFolders, p.uploadOverwrite, p.uploadAsTask, p.readmeCollapsed]).toEqual([
      28, 'list', 220, true, false, false, true, false, false,
    ])
    expect([...p.expanded]).toEqual(['/a', '/b'])
    expect({ ...p.sort }).toEqual({ key: 'name', dir: 'desc' })
    expect({ ...p.colWidths }).toEqual({ size: 92, type: 200, modified: 148, created: 148 })
  })

  it('defaults mixFolders to false, persists updates, and restores valid values', async () => {
    let m = await startWith('{}')
    expect(m.prefs.mixFolders).toBe(false)
    m.setPref('mixFolders', true)
    expect(m.prefs.mixFolders).toBe(true)
    expect(JSON.parse(localStorage.getItem('olw.prefs') ?? '{}').mixFolders).toBe(true)
    m = await startWith(localStorage.getItem('olw.prefs') ?? '{}')
    expect(m.prefs.mixFolders).toBe(true)
  })

  it('a folder-tree width out of the splitter’s range is brought back into it (160–400); so are column widths (48–480)', async () => {
    let m = await startWith(JSON.stringify({ treeWidth: 5000, colWidths: { size: 2, type: 9000 } }))
    expect(m.prefs.treeWidth).toBe(m.TREE_MAX)
    expect([m.prefs.colWidths.size, m.prefs.colWidths.type]).toEqual([48, 480])
    m = await startWith(JSON.stringify({ treeWidth: -20 }))
    expect(m.prefs.treeWidth).toBe(m.TREE_MIN)
    m = await startWith(JSON.stringify({ treeWidth: 287, rowHeight: 36, view: 'grid', sort: { key: null, dir: 'asc' } }))
    expect([m.prefs.treeWidth, m.prefs.rowHeight, m.prefs.view, m.prefs.sort.key]).toEqual([287, 36, 'grid', null])
    expect([m.TREE_MIN, m.TREE_MAX]).toEqual([160, 400])
  })

  it('falls back to defaults for invalid offlineTool and offlinePolicy', async () => {
    const m = await startWith(JSON.stringify({ offlineTool: 42, offlinePolicy: 'x' }))
    expect(m.prefs.offlineTool).toBe('')
    expect(m.prefs.offlinePolicy).toBe('delete_on_upload_succeed')
    const valid = await startWith(JSON.stringify({ offlineTool: 'aria2', offlinePolicy: 'upload_download_stream' }))
    expect(valid.prefs.offlineTool).toBe('aria2')
    expect(valid.prefs.offlinePolicy).toBe('upload_download_stream')
  })
})
