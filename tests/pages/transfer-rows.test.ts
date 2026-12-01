import { describe, expect, it } from 'vitest'
import type { TaskInfo } from '~/api/task'
import type { Filter } from '~/lib/task-state'
import {
  categoryOfSub,
  filterCounts,
  groupBytes,
  groupState,
  stateView,
  taskRows,
  visibleRows,
  withLocal,
  type GroupRow,
} from '~/pages/transfer/rows'

const U1 = '0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0'
const T = (id: string, state: number, name: string, x: Partial<TaskInfo> = {}): TaskInfo => ({
  id,
  name,
  creator: 'admin',
  creator_role: 2,
  state,
  status: '',
  progress: 0,
  start_time: '2026-12-01T10:00:00Z',
  end_time: null,
  total_bytes: 0,
  error: '',
  ...x,
})
const tr = (id: string, state: number, file: string) => ({
  type: 'offline_download_transfer' as const,
  task: T(id, state, `transfer [](/tmp/aria2/${U1}/某剧 第一季/${file}) to [/本地存储](/下载/某剧 第一季)`),
})
const dl = (id: string, state: number) => ({
  type: 'offline_download' as const,
  task: T(id, state, 'download https://h/a.iso to (/本地存储/下载)'),
})

describe('transfer rows', () => {
  it('groups transfers that share a temp folder, keeps a lone one as a plain row', () => {
    const rows = taskRows([tr('a', 2, 'E01.mkv'), tr('b', 7, 'E02.mkv'), tr('c', 1, 'E03.mkv'), dl('d', 0)], '/')
    expect(rows.map((r) => r.key)).toEqual([`group:${U1}`, 'offline_download:d'])
    expect(rows[0]).toMatchObject({
      kind: 'group',
      name: '某剧 第一季',
      done: 1,
      total: 3,
      state: 1,
      dest: { text: '本地存储/下载/某剧 第一季', path: '/本地存储/下载/某剧 第一季' },
    })
    expect((rows[0] as GroupRow).members.map((m) => m.task.id)).toEqual(['c', 'b', 'a'])
    expect(taskRows([tr('a', 1, 'E01.mkv')], '/')[0]!.kind).toBe('task')
  })

  it('shows destinations below the base path, without a link outside it', () => {
    expect(taskRows([dl('d', 0)], '/本地存储')[0]!.dest).toEqual({ text: '下载', path: '/下载' })
    expect(taskRows([dl('d', 0)], '/other')[0]!.dest).toEqual({ text: '本地存储/下载', path: null })
  })

  it('flattens open groups and filters by state (a group shows while one of its members matches)', () => {
    const rows = taskRows([tr('a', 2, 'E01.mkv'), tr('b', 7, 'E02.mkv'), tr('c', 1, 'E03.mkv'), dl('d', 0)], '/')
    const keys = (filter: Filter, open: string[] = []) =>
      visibleRows(rows, { filter, expanded: new Set(open), statusOf: () => 'done' }).map((v) => `${v.depth}:${v.row.key}`)
    expect(keys('all', [`group:${U1}`])).toEqual([
      `0:group:${U1}`,
      '1:offline_download_transfer:c',
      '1:offline_download_transfer:b',
      '1:offline_download_transfer:a',
      '0:offline_download:d',
    ])
    expect(keys('failed', [`group:${U1}`])).toEqual([`0:group:${U1}`, '1:offline_download_transfer:b'])
    expect(keys('running')).toEqual([`0:group:${U1}`, '0:offline_download:d'])
    expect(keys('finished')).toEqual([`0:group:${U1}`])
  })

  it('counts phases, computes group state and maps sub routes to categories', () => {
    expect(filterCounts(['finished', 'failed', 'running', 'running'])).toEqual({
      all: 4,
      running: 2,
      failed: 1,
      finished: 1,
    })
    expect([[2, 2, 7], [2, 1, 0], [0, 8], [2, 4], [2, 2], [5, 2], [3, 2]].map(groupState)).toEqual([7, 1, 0, 4, 2, 5, 3])
    expect(['', 'all', 'offline', 'upload', 'copy', 'decompress', 'downloaders', 'x'].map(categoryOfSub)).toEqual([
      'all',
      'all',
      'offline',
      'upload',
      'copy',
      'decompress',
      'all',
      'all',
    ])
  })

  it('sums a group’s bytes over the members that know their size', () => {
    const g = (xs: [state: number, progress: number, total: number][]) =>
      taskRows(
        xs.map(([state, progress, total_bytes], i) => ({
          type: 'offline_download_transfer' as const,
          task: T(`m${i}`, state, `transfer [](/tmp/aria2/${U1}/剧/E${i}.mkv) to [/本地存储](/下载/剧)`, {
            progress,
            total_bytes,
          }),
        })),
        '/',
      )[0] as GroupRow
    expect(groupBytes(g([[2, 0, 1000], [1, 50, 2000], [0, 0, 0]]).members)).toEqual({ sent: 2000, total: 3000 })
    expect(groupBytes(g([[0, 0, 0], [1, 10, -1]]).members)).toEqual({ sent: 0, total: 0 })
  })

  it('labels states per task type (spec §6.4)', () => {
    expect(stateView('offline_download', { state: 1, status: '' })).toEqual({
      label: 'task.st_downloading',
      tone: 'dl',
      icon: 'download',
      bar: 'blue',
    })
    expect(stateView('offline_download_transfer', { state: 1, status: '' })).toEqual({
      label: 'task.st_transferring',
      tone: 'tr',
      icon: 'upload',
      bar: 'teal',
    })
    expect(stateView('offline_download', { state: 1, status: 'offline download completed, waiting for seeding' }).label).toBe(
      'task.st_seeding',
    )
    expect(
      (['copy', 'move', 'decompress', 'decompress_upload', 'upload'] as const).map((t) => stateView(t, { state: 1, status: '' }).label),
    ).toEqual(['task.st_copying', 'task.st_moving', 'task.st_decompressing', 'task.st_transferring', 'task.st_uploading'])
    expect(stateView('copy', { state: 8, status: '' })).toEqual({ label: 'task.st_waiting', tone: 'wait', icon: null, bar: 'blue' })
    expect(stateView('copy', { state: 3, status: '' }).label).toBe('task.st_canceling')
    expect([5, 6, 7].map((s) => stateView('copy', { state: s, status: '' }).label)).toEqual([
      'task.st_failed',
      'task.st_failed',
      'task.st_failed',
    ])
    expect(stateView('copy', { state: 2, status: '' })).toEqual({ label: 'task.st_done', tone: 'ok', icon: null, bar: 'green' })
    expect(stateView('copy', { state: 4, status: '' })).toEqual({ label: 'task.st_canceled', tone: 'off', icon: null, bar: 'green' })
  })

  it('puts local uploads first, in the 上传 and 全部 categories only', () => {
    const rows = taskRows([dl('d', 0)], '/')
    expect(withLocal(rows, [{ id: 'up1' }], 'upload').map((r) => r.key)).toEqual(['local:up1', 'offline_download:d'])
    expect(withLocal(rows, [{ id: 'up1' }], 'offline').map((r) => r.key)).toEqual(['offline_download:d'])
  })

  it('never carries the decompress password', () => {
    const rows = taskRows(
      [
        { type: 'decompress', task: T('x', 7, 'decompress [/m](/a.zip)[/] to [/m](/d) with password <S3cr3t>') },
        { type: 'decompress', task: T('y', 7, 'decompress weird with password <S3cr3t>') },
      ],
      '/',
    )
    expect(JSON.stringify(rows)).not.toContain('S3cr3t')
  })

  it('builds rows for 2000 tasks quickly', () => {
    const many = Array.from({ length: 2000 }, (_, i) => (i % 4 ? tr(`t${i}`, i % 3, `E${i}.mkv`) : dl(`d${i}`, 1)))
    const t0 = performance.now()
    taskRows(many, '/')
    expect(performance.now() - t0).toBeLessThan(150)
  })
})
