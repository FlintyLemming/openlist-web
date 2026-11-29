import { describe, expect, it } from 'vitest'
import type { Obj } from '~/api/types'
import { sortObjs } from '~/lib/sort'

const mk = (name: string): Obj => ({ name, size: 0, is_dir: false, modified: '', created: '', sign: '', thumb: '', type: 0 })

describe('sortObjs performance', () => {
  it('sorts 20000 objects quickly', () => {
    const objs = Array.from({ length: 20000 }, (_, i) => mk(`file-${(i * 7919) % 20000}.txt`))
    const t0 = performance.now()
    const out = sortObjs(objs, { key: 'name', dir: 'asc' }, 'zh-CN', () => '')
    expect(performance.now() - t0).toBeLessThan(500)
    expect(out[0]!.name).toBe('file-0.txt')
    expect(out[19999]!.name).toBe('file-19999.txt')
  })
})
