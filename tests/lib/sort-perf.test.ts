import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'
import { sortObjs } from '~/lib/sort'

const mk = (name: string): Obj => ({ name, size: 0, is_dir: false, modified: '', created: '', sign: '', thumb: '', type: 0 })

afterEach(() => vi.restoreAllMocks())

// What keeps 20000 names fast is one shared Intl.Collator instead of localeCompare per comparison (each of those
// builds a collator). Pin that, not wall-clock time, which a busy machine makes flaky.
describe('sortObjs performance', () => {
  it('sorts 20000 objects with one collator and no localeCompare', () => {
    const objs = Array.from({ length: 20000 }, (_, i) => mk(`file-${(i * 7919) % 20000}.txt`))
    const ctor = vi.spyOn(Intl, 'Collator')
    const lc = vi.spyOn(String.prototype, 'localeCompare')
    const out = sortObjs(objs, { key: 'name', dir: 'asc' }, 'zh-CN', () => '')
    expect(ctor).toHaveBeenCalledTimes(1)
    expect(lc).not.toHaveBeenCalled()
    expect(out[0]!.name).toBe('file-0.txt')
    expect(out[19999]!.name).toBe('file-19999.txt')
  })
})
