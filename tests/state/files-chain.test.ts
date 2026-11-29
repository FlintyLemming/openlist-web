import { createEffect, createRoot, on } from 'solid-js'
import { describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'
import { createDirStore } from '~/state/files'

// Kept apart from files.test.ts: that file resets modules per test, which would load a second Solid here.
const obj = (name: string): Obj => ({ name, size: 1, is_dir: false, modified: '', created: '', sign: '', thumb: '', type: 0 })
const page = (names: string[]) => ({
  code: 200, message: '', data: { content: names.map(obj), total: 5, readme: '', header: '', write: true, provider: 'Local' },
})

describe('dir store load-more chaining', () => {
  it('a landed page can start the next load-more right away (auto load more keeps going)', async () => {
    const pages: Record<number, string[]> = { 1: ['1', '2'], 2: ['3', '4'], 3: ['5'] }
    const list = vi.fn(async (a: { page?: number }) => page(pages[a.page ?? 1]!))
    const s = createDirStore({ list: list as never, hideRules: () => [], pageSize: () => 2 })
    await s.open('/a')
    // Like the auto-load effect: each appended page that leaves the list end in view asks for the next one.
    const dispose = createRoot((d) => {
      createEffect(on(s.data, (data) => data && data.page > 1 && data.hasMore && void s.loadMore(), { defer: true }))
      return d
    })
    await s.loadMore()
    await new Promise((r) => setTimeout(r, 0))
    expect(s.data()!.objs.map((o) => o.name)).toEqual(['1', '2', '3', '4', '5'])
    dispose()
  })
})
