import { describe, expect, it } from 'vitest'
import type { UploadHooks } from '~/api/upload'
import { createUploadQueue } from '~/state/uploads'

describe('upload queue performance', () => {
  it('a progress tick costs O(1), even with 10 000 uploads queued', () => {
    const hooks: UploadHooks[] = []
    const q = createUploadQueue({
      uploadFn: (_f, _p, _o, h) => {
        hooks.push(h)
        return new Promise(() => {})
      },
      onFinished: () => {},
      passwordFor: () => '',
      account: () => 'a',
    })
    q.enqueue(
      Array.from({ length: 10_000 }, (_, i) => ({ file: new File(['x'], `f${i}`), relPath: `f${i}` })),
      '/',
      { overwrite: false, asTask: false },
    )
    const t0 = performance.now()
    for (let i = 0; i < 10_000; i++) hooks[0]!.onProgress(i / 100, 1000)
    expect(performance.now() - t0).toBeLessThan(300)
    expect(q.uploads()[0]!.progress).toBeCloseTo(99.99, 2)
    expect(q.activeCount()).toBe(10_000)
  })
})
