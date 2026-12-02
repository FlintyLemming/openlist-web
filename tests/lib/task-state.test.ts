import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TaskInfo } from '~/api/task'
import { setLocale } from '~/i18n'
import {
  ALL_TYPES,
  TYPES_OF,
  canCancel,
  canDelete,
  canRetry,
  categoryOf,
  compareTasks,
  matchesFilter,
  phaseOf,
  runningCount,
  splitByType,
} from '~/lib/task-state'

const tk = (id: string, state: number, start: string | null, end: string | null = null, name = id): TaskInfo => ({
  id,
  name,
  creator: 'admin',
  creator_role: 2,
  state,
  status: '',
  progress: 0,
  start_time: start,
  end_time: end,
  total_bytes: 0,
  error: '',
})

describe('task-state', () => {
  it('maps categories, phases, actions and filters', () => {
    expect(ALL_TYPES).toEqual([
      'offline_download',
      'offline_download_transfer',
      'upload',
      'copy',
      'move',
      'decompress',
      'decompress_upload',
    ])
    expect(TYPES_OF.offline).toEqual(['offline_download', 'offline_download_transfer'])
    expect(TYPES_OF.upload).toEqual(['upload'])
    expect(TYPES_OF.copy).toEqual(['copy', 'move'])
    expect(TYPES_OF.decompress).toEqual(['decompress', 'decompress_upload'])
    expect(TYPES_OF.all).toEqual(ALL_TYPES)
    expect(categoryOf('move')).toBe('copy')
    expect(categoryOf('decompress_upload')).toBe('decompress')
    const S = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
    expect(S.map(phaseOf)).toEqual([
      'running',
      'running',
      'finished',
      'running',
      'finished',
      'failed',
      'failed',
      'failed',
      'running',
      'running',
    ])
    expect(phaseOf(42)).toBe('running')
    expect(S.filter((s) => canCancel(s))).toEqual([0, 1, 5, 6, 8, 9])
    expect(S.filter((s) => canRetry(s))).toEqual([7])
    expect(S.filter((s) => canDelete(s))).toEqual([2, 4, 7])
    expect(runningCount(S.map((state) => ({ state })))).toBe(5)
    expect([
      matchesFilter(5, 'failed'),
      matchesFilter(4, 'finished'),
      matchesFilter(5, 'running'),
      matchesFilter(5, 'all'),
    ]).toEqual([true, true, false, true])
  })

  it('sorts the same way whatever order the backend sends', () => {
    const xs = [
      tk('done-old', 2, '2026-12-01T10:00:00Z', '2026-12-01T10:05:00Z'),
      tk('run-new', 1, '2026-12-01T11:00:00Z'),
      tk('wait', 0, null),
      tk('fail', 7, '2026-12-01T09:00:00Z', '2026-12-01T09:01:00Z'),
      tk('run-old', 1, '2026-12-01T08:00:00Z'),
      tk('cancel', 4, '2026-12-01T12:00:00Z', '2026-12-01T12:00:01Z'),
      tk('done-new', 2, '2026-12-01T10:00:00Z', '2026-12-01T10:30:00Z'),
      tk('errored', 5, '2026-12-01T07:00:00Z'),
    ]
    const want = ['run-new', 'run-old', 'wait', 'errored', 'fail', 'cancel', 'done-new', 'done-old']
    expect([...xs].sort(compareTasks).map((t) => t.id)).toEqual(want)
    expect([...xs].reverse().sort(compareTasks).map((t) => t.id)).toEqual(want)
    expect([tk('b', 1, 'x', null, 'a10'), tk('a', 1, 'x', null, 'a2')].sort(compareTasks).map((t) => t.id)).toEqual([
      'a',
      'b',
    ])
  })

  it('splits mixed items by task type', () => {
    expect(
      splitByType([
        { type: 'copy', id: 'a' },
        { type: 'move', id: 'b' },
        { type: 'copy', id: 'c' },
      ] as const),
    ).toEqual(
      new Map([
        ['copy', ['a', 'c']],
        ['move', ['b']],
      ]),
    )
  })

  it('uses and caches a locale-aware Intl.Collator matching locale()', async () => {
    const OrigCollator = Intl.Collator
    const seen: string[] = []
    const SpyCollator = vi.fn(function (locales?: string | string[], options?: Intl.CollatorOptions) {
      seen.push(String(locales))
      return new OrigCollator(locales, options)
    }) as unknown as typeof Intl.Collator
    vi.spyOn(Intl, 'Collator').mockImplementation(SpyCollator as never)

    try {
      await setLocale('en')
      compareTasks(tk('a', 1, 'x', null, 'alpha'), tk('b', 1, 'x', null, 'beta'))
      compareTasks(tk('c', 1, 'x', null, 'alpha'), tk('d', 1, 'x', null, 'beta'))
      expect(seen).toEqual(['en'])

      await setLocale('zh-CN')
      const zhPair = [tk('b', 1, 'x', null, '中'), tk('a', 1, 'x', null, '啊')]
      const sorted = [...zhPair].sort(compareTasks)
      expect(sorted.map((x) => x.name)).toEqual(
        [...zhPair.map((x) => x.name)].sort(new OrigCollator('zh-CN', { numeric: true, sensitivity: 'base' }).compare),
      )
    } finally {
      vi.restoreAllMocks()
      await setLocale('zh-CN')
    }
  })
})

afterEach(async () => {
  await setLocale('zh-CN')
})
