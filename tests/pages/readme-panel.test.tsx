import { cleanup, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'
import type { DirData } from '~/state/files'

vi.mock('~/state/session', () => ({ settingBool: () => true, me: () => ({ base_path: '/' }), token: () => 'tok' }))
vi.mock('~/ui/Markdown', () => ({ Markdown: (p: { source: string }) => <div class="md">{p.source}</div> }))

const file = (name: string): Obj => ({ name, size: 1, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: 0 })
const d = (): DirData =>
  ({ path: '/a', objs: [], allObjs: [file('README.md')], total: 1, readme: '', header: '', write: false, provider: '', page: 1, hasMore: false }) as DirData

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ReadmeBlock', () => {
  it('fetches the readme through /p with the sign and the token, and renders it', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, text: async () => '# hello' })
    vi.stubGlobal('fetch', f)
    const { ReadmeBlock } = await import('~/pages/files/ReadmePanel')
    render(() => <ReadmeBlock d={d()} />)
    await waitFor(() => expect(screen.getByText('# hello')).toBeTruthy())
    expect(f.mock.calls[0]![0]).toContain('/p/a/README.md?sign=sg')
    expect(f.mock.calls[0]![1]).toEqual({ headers: { Authorization: 'tok' } })
  })

  it('shows a muted failure line instead of an empty block when the fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, text: async () => '' }))
    const { ReadmeBlock } = await import('~/pages/files/ReadmePanel')
    render(() => <ReadmeBlock d={d()} />)
    await waitFor(() => expect(screen.getByText('无法加载说明文档')).toBeTruthy())
  })
})
