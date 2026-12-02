import { cleanup, fireEvent, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData } from '~/api/types'

const mocks = vi.hoisted(() => ({ fsGet: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), fsGet: (...a: unknown[]) => mocks.fsGet(...a) }))

import { setLocale } from '~/i18n'
import { detailsDialog } from '~/pages/files/dialogs/DetailsDialog'

const sample: FsGetData = {
  name: 'archive.tar',
  size: 1234567,
  is_dir: false,
  modified: '2026-12-01T10:00:00Z',
  created: '2026-12-01T09:00:00Z',
  sign: 'sig',
  thumb: '',
  type: 0,
  raw_url: '',
  readme: '',
  header: '',
  provider: 'Local',
  related: null,
}

beforeEach(async () => {
  await setLocale('zh-CN')
  mocks.fsGet.mockReset().mockResolvedValue({ code: 200, message: '', data: sample })
})

afterEach(async () => {
  cleanup()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  await setLocale('zh-CN')
})

describe('DetailsDialog', () => {
  it('formats byte count with the active locale()', async () => {
    const spy = vi.spyOn(Number.prototype, 'toLocaleString')
    const done = detailsDialog({ dir: '/', name: 'archive.tar', linkOf: () => '' })
    expect(await screen.findByText(/1,234,567 B/)).toBeTruthy()
    expect(spy).toHaveBeenCalledWith('zh-CN')

    spy.mockClear()
    await setLocale('en')
    expect(await screen.findByText(/1,234,567 B/)).toBeTruthy()
    expect(spy).toHaveBeenCalledWith('en')

    fireEvent.click(document.querySelector('.dlg-foot .btn.primary')!)
    await done
  })

  it('localizes known provider names in zh-CN and updates reactively when switching to en', async () => {
    mocks.fsGet.mockResolvedValue({ code: 200, message: '', data: { ...sample, provider: 'AliyundriveOpen' } })
    const done = detailsDialog({ dir: '/', name: 'archive.tar', linkOf: () => '' })

    expect(await screen.findByText('阿里云盘 Open')).toBeTruthy()

    await setLocale('en')
    expect(await screen.findByText('AliyundriveOpen')).toBeTruthy()
    expect(screen.queryByText('阿里云盘 Open')).toBeNull()

    await setLocale('zh-CN')
    expect(await screen.findByText('阿里云盘 Open')).toBeTruthy()

    fireEvent.click(document.querySelector('.dlg-foot .btn.primary')!)
    await done
  })

  it('falls back to raw provider string for unknown providers', async () => {
    mocks.fsGet.mockResolvedValue({ code: 200, message: '', data: { ...sample, provider: 'custom_unknown_driver' } })
    const done = detailsDialog({ dir: '/', name: 'archive.tar', linkOf: () => '' })

    expect(await screen.findByText('custom_unknown_driver')).toBeTruthy()
    await (await import('~/pages/manage/storages/driverLabels')).ensureDriversDict()
    expect(screen.getByText('custom_unknown_driver')).toBeTruthy()
    expect(screen.queryByText('Custom unknown driver')).toBeNull()

    await setLocale('en')
    expect(await screen.findByText('Storage driver')).toBeTruthy()
    expect(screen.getByText('custom_unknown_driver')).toBeTruthy()
    expect(screen.queryByText('Custom unknown driver')).toBeNull()

    fireEvent.click(document.querySelector('.dlg-foot .btn.primary')!)
    await done
  })
})
