import { cleanup, render, waitFor } from '@solidjs/testing-library'
import { createComponent, createRoot, createSignal } from 'solid-js'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Storage } from '~/api/storage'

const api = vi.hoisted(() => ({
  storageList: vi.fn(),
  fsDirs: vi.fn(),
}))

const sessionState = vi.hoisted(() => ({
  admin: false,
  acc: '',
}))

const [mockBasePath, setMockBasePath] = createSignal('/')

vi.mock('~/api/storage', async (orig) => ({ ...(await orig<object>()), storageList: api.storageList }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), fsDirs: api.fsDirs }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => (sessionState.acc ? { id: 1, username: 'admin', base_path: mockBasePath(), role: sessionState.admin ? 2 : 0, permission: 0, disabled: false } : null),
  isAdmin: () => sessionState.admin,
  account: () => sessionState.acc,
}))

import {
  invalidateRootIcons,
  NAS_DRIVERS,
  storageIconKind,
  useRootIcons,
} from '~/pages/files/rootIcons'
import { TreePane } from '~/pages/files/TreePane'
import { prefs, setPref } from '~/state/prefs'
import { resetAccount } from '~/state/session'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const flush = () => new Promise((r) => setTimeout(r, 0))

const entry = (mount_path: string, driver: string) => ({ mount_path, driver }) as Storage

let dispose: (() => void) | null = null

beforeAll(async () => {
  await import('~/api/storage')
})

beforeEach(() => {
  api.storageList.mockReset()
  api.fsDirs.mockReset().mockResolvedValue(ok([]))
  sessionState.admin = false
  sessionState.acc = ''
  setMockBasePath('/')
  setPref('treeCollapsed', false)
  resetAccount()
})

afterEach(() => {
  dispose?.()
  dispose = null
  cleanup()
  resetAccount()
})

describe('rootIcons', () => {
  it('classifies NAS drivers vs cloud drivers via storageIconKind', () => {
    for (const d of ['Local', 'SMB', 'FTP', 'SFTP', 'WebDav', 'Alias', 'Virtual']) {
      expect(NAS_DRIVERS.has(d), d).toBe(true)
      expect(storageIconKind(d), d).toBe('nas')
    }
    for (const d of ['AliyundriveOpen', 'OneDrive', 'S3', 'GoogleDrive']) {
      expect(storageIconKind(d), d).toBe('cloud')
    }
  })

  it('never calls storageList for non-admins and always returns nas', async () => {
    sessionState.admin = false
    sessionState.acc = '3\ntester\n/'
    let iconFor!: (name: string) => 'nas' | 'cloud'
    createRoot((d) => {
      dispose = d
      iconFor = useRootIcons()
    })
    await flush()
    expect(api.storageList).not.toHaveBeenCalled()
    expect(iconFor('云盘')).toBe('nas')
    expect(iconFor('本地存储')).toBe('nas')
  })

  it('lazily maps top-level single-segment mounts for admins without letting nested paths overwrite parents', async () => {
    sessionState.admin = true
    sessionState.acc = '1\nadmin\n/'
    api.storageList.mockResolvedValue(
      ok({
        content: [
          entry('/云盘', 'OneDrive'),
          entry('/本地存储', 'Local'),
          entry('/本地存储/子云盘', 'OneDrive'),
        ],
        total: 3,
      }),
    )

    let iconFor!: (name: string) => 'nas' | 'cloud'
    createRoot((d) => {
      dispose = d
      iconFor = useRootIcons()
    })

    await waitFor(() => expect(api.storageList).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(iconFor('云盘')).toBe('cloud'))
    expect(iconFor('本地存储')).toBe('nas')
    expect(iconFor('子云盘')).toBe('nas')
  })

  it('silently keeps nas on 403/500 responses without throwing', async () => {
    sessionState.admin = true
    sessionState.acc = '1\nadmin\n/'
    api.storageList.mockResolvedValue({ code: 403, message: 'forbidden', data: null })

    let iconFor!: (name: string) => 'nas' | 'cloud'
    createRoot((d) => {
      dispose = d
      iconFor = useRootIcons()
    })
    await waitFor(() => expect(api.storageList).toHaveBeenCalledTimes(1))
    expect(iconFor('云盘')).toBe('nas')

    api.storageList.mockResolvedValue({ code: 500, message: 'boom', data: null })
    invalidateRootIcons()
    await waitFor(() => expect(api.storageList).toHaveBeenCalledTimes(2))
    expect(iconFor('云盘')).toBe('nas')
  })

  it('clears the map on resetAccount() and drops stale responses from the previous account', async () => {
    sessionState.admin = true
    sessionState.acc = '1\nadmin\n/'

    let resolveFirst!: (v: unknown) => void
    api.storageList.mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))

    let iconFor!: (name: string) => 'nas' | 'cloud'
    createRoot((d) => {
      dispose = d
      iconFor = useRootIcons()
    })
    await waitFor(() => expect(api.storageList).toHaveBeenCalledTimes(1))

    // Switch account before the first request finishes
    sessionState.admin = false
    sessionState.acc = '3\ntester\n/'
    resetAccount()

    // Stale admin response arrives late: must be ignored
    resolveFirst(ok({ content: [entry('/云盘', 'OneDrive')], total: 1 }))
    await flush()
    expect(iconFor('云盘')).toBe('nas')

    // Populated map clears immediately on resetAccount()
    sessionState.admin = true
    sessionState.acc = '1\nadmin\n/'
    api.storageList.mockResolvedValueOnce(ok({ content: [entry('/云盘', 'OneDrive')], total: 1 }))
    dispose?.()
    createRoot((d) => {
      dispose = d
      iconFor = useRootIcons()
    })
    await waitFor(() => expect(iconFor('云盘')).toBe('cloud'))

    resetAccount()
    expect(iconFor('云盘')).toBe('nas')
  })

  it('wires TreePane FolderTree root icons to show cloud vs NAS icons for admins', async () => {
    sessionState.admin = true
    sessionState.acc = '1\nadmin\n/'
    expect(prefs.treeCollapsed).toBe(false)
    api.fsDirs.mockResolvedValue(ok([{ name: '云盘', modified: '' }, { name: '本地存储', modified: '' }]))
    api.storageList.mockResolvedValue(
      ok({
        content: [entry('/云盘', 'OneDrive'), entry('/本地存储', 'Local')],
        total: 2,
      }),
    )

    const { container } = render(() =>
      createComponent(TreePane, { current: '/', onSelect: () => {}, drawer: false, onDrawer: () => {} }),
    )

    await waitFor(() => {
      const cloudNode = container.querySelector('[data-path="/云盘"] .ficon')
      expect(cloudNode?.innerHTML).toContain('#3a9bf0')
    })
    const nasNode = container.querySelector('[data-path="/本地存储"] .ficon')
    expect(nasNode?.innerHTML).toContain('#55687c')
  })

  it('resolves root icons relative to non-root admin base_path without cross-prefix pollution', async () => {
    sessionState.admin = true
    sessionState.acc = '1\nadmin\n/team'
    setMockBasePath('/team')
    api.storageList.mockResolvedValue(
      ok({
        content: [
          entry('/team', 'OneDrive'),
          entry('/team/cloud', 'OneDrive'),
          entry('/team/local', 'Local'),
          entry('/team/local/nested', 'OneDrive'),
          entry('/cloud', 'OneDrive'),
          entry('/team2/cloud', 'OneDrive'),
          entry('/team2/other', 'OneDrive'),
        ],
        total: 7,
      }),
    )

    let iconFor!: (name: string) => 'nas' | 'cloud'
    createRoot((d) => {
      dispose = d
      iconFor = useRootIcons()
    })

    await waitFor(() => expect(api.storageList).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(iconFor('cloud')).toBe('cloud'))
    expect(iconFor('local')).toBe('nas')
    expect(iconFor('nested')).toBe('nas')
    expect(iconFor('other')).toBe('nas')
    expect(iconFor('team')).toBe('nas')

    // Unrelated root /cloud or /team2/cloud must NOT pollute when /team/cloud is Local
    api.storageList.mockResolvedValue(
      ok({
        content: [entry('/cloud', 'OneDrive'), entry('/team2/cloud', 'OneDrive'), entry('/team/cloud', 'Local')],
        total: 3,
      }),
    )
    invalidateRootIcons()
    await waitFor(() => expect(api.storageList).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(iconFor('cloud')).toBe('nas'))

    // Recomputes when base_path changes
    api.storageList.mockResolvedValue(ok({ content: [entry('/team2/other', 'OneDrive')], total: 1 }))
    setMockBasePath('/team2')
    await waitFor(() => expect(api.storageList).toHaveBeenCalledTimes(3))
    await waitFor(() => expect(iconFor('other')).toBe('cloud'))
  })
})
