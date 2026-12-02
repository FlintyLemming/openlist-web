import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SettingItem } from '~/api/admin'

const mocks = vi.hoisted(() => ({
  settingList: vi.fn(),
  settingSave: vi.fn(),
  settingGet: vi.fn(),
  pickServerFolder: vi.fn(),
  refreshPublicSettings: vi.fn(),
  basePath: '/team',
}))

vi.mock('~/api/admin', async (orig) => ({
  ...(await orig<object>()),
  settingList: (...a: unknown[]) => mocks.settingList(...a),
  settingSave: (...a: unknown[]) => mocks.settingSave(...a),
  settingGet: (...a: unknown[]) => mocks.settingGet(...a),
}))

vi.mock('~/pages/manage/path', async (orig) => ({
  ...(await orig<object>()),
  pickServerFolder: (...a: unknown[]) => mocks.pickServerFolder(...a),
}))

vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  account: () => `1\nadmin\n${mocks.basePath}`,
  me: () => ({ id: 1, username: 'admin', base_path: mocks.basePath, role: 2, permission: 0x71ff, disabled: false }),
  refreshPublicSettings: (...a: unknown[]) => mocks.refreshPublicSettings(...a),
}))

import { setLocale } from '~/i18n'
import { setDirtyGuard } from '~/pages/manage/context'
import { ensureManageDict } from '~/pages/manage/i18n'
import { ensureSettingDict } from '~/pages/manage/settings/dict'
import SettingsPage from '~/pages/manage/settings/SettingsPage'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })

const s3Items = (buckets = '[{"name":"media","path":"/team/media"}]'): SettingItem[] => [
  { key: 's3_access_key_id', value: 'old-ak', help: '', type: 'string', options: '', group: 9, flag: 1, index: 0 },
  { key: 's3_secret_access_key', value: 'old-sk', help: '', type: 'string', options: '', group: 9, flag: 1, index: 1 },
  { key: 's3_buckets', value: buckets, help: '', type: 'string', options: '', group: 9, flag: 1, index: 2 },
]

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureManageDict('zh-CN')
  await ensureSettingDict('zh-CN')
})

beforeEach(() => {
  mocks.basePath = '/team'
  mocks.settingList.mockReset().mockResolvedValue(ok(s3Items()))
  mocks.settingSave.mockReset().mockResolvedValue(ok(null))
  mocks.settingGet.mockReset().mockResolvedValue(
    ok({ key: 'token', value: 'tok-abc', help: '', type: 'string', options: '', group: 0, flag: 1, index: 0 }),
  )
  mocks.pickServerFolder.mockReset().mockResolvedValue('/team/docs')
  mocks.refreshPublicSettings.mockReset().mockResolvedValue(true)
  setDirtyGuard(null)
})

afterEach(() => {
  cleanup()
  setDirtyGuard(null)
})

describe('SettingsPage global & s3 specializations', () => {
  it('mounts ApiTokenCard in global settings header', async () => {
    mocks.settingList.mockResolvedValueOnce(
      ok([{ key: 'package_download', value: 'true', help: '', type: 'bool', options: '', group: 4, flag: 0, index: 0 }]),
    )
    render(() => <SettingsPage group="global" />)
    expect(await screen.findByText('API 令牌')).toBeTruthy()
    await waitFor(() => expect(mocks.settingGet).toHaveBeenCalledWith('token'))
  })

  it('renders S3 restart banner, bucket table with pickServerFolder, add/remove dirtying, and saves serialized JSON', async () => {
    render(() => <SettingsPage group="s3" />)

    expect(await screen.findByText(/修改 S3 配置后需重启 OpenList 生效/)).toBeTruthy()

    const saveBtn = screen.getByRole('button', { name: '保存更改' }) as HTMLButtonElement
    expect(saveBtn.disabled).toBe(true)

    // Add a new bucket row -> dirty enabled
    fireEvent.click(screen.getByRole('button', { name: '添加存储桶' }))
    expect(saveBtn.disabled).toBe(false)

    const nameInputs = screen.getAllByLabelText('桶名称') as HTMLInputElement[]
    const pathInputs = screen.getAllByLabelText('映射路径') as HTMLInputElement[]
    expect(nameInputs).toHaveLength(2)
    expect(nameInputs[0]!.closest('td')?.getAttribute('data-label')).toBe('桶名称')
    expect(pathInputs[0]!.closest('td')?.getAttribute('data-label')).toBe('映射路径')
    expect(nameInputs[0]!.value).toBe('media')
    expect(pathInputs[0]!.value).toBe('/team/media')

    // Fill name and pick folder with admin's base_path
    fireEvent.input(nameInputs[1]!, { target: { value: 'docs' } })
    const browseBtns = screen.getAllByRole('button', { name: '浏览…' })
    fireEvent.click(browseBtns[1]!)
    await waitFor(() =>
      expect(mocks.pickServerFolder).toHaveBeenCalledWith(
        expect.objectContaining({ base: '/team' }),
      ),
    )
    await waitFor(() => expect((screen.getAllByLabelText('映射路径')[1] as HTMLInputElement).value).toBe('/team/docs'))

    // Remove first row and save
    const delBtns = screen.getAllByRole('button', { name: '删除' })
    fireEvent.click(delBtns[0]!)
    fireEvent.click(saveBtn)
    await waitFor(() => expect(mocks.settingSave).toHaveBeenCalledTimes(1))
    const saved = mocks.settingSave.mock.calls[0]?.[0] as SettingItem[]
    expect(saved).toHaveLength(1)
    expect(saved[0]?.key).toBe('s3_buckets')
    expect(JSON.parse(saved[0]!.value)).toEqual([{ name: 'docs', path: '/team/docs' }])
  })

  it('shows inline validation error and blocks save on empty or duplicate bucket names', async () => {
    render(() => <SettingsPage group="s3" />)
    await screen.findByText(/修改 S3 配置后需重启 OpenList 生效/)

    // Add empty row -> inline empty_name error blocks save
    fireEvent.click(screen.getByRole('button', { name: '添加存储桶' }))
    expect(screen.getByText('桶名称不能为空')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '保存更改' }))
    expect(mocks.settingSave).not.toHaveBeenCalled()

    // Duplicate bucket name -> blocks save
    const nameInputs = screen.getAllByLabelText('桶名称') as HTMLInputElement[]
    const pathInputs = screen.getAllByLabelText('映射路径') as HTMLInputElement[]
    fireEvent.input(nameInputs[1]!, { target: { value: 'media' } })
    fireEvent.input(pathInputs[1]!, { target: { value: '/team/media2' } })
    expect(screen.getByText('桶名称不能重复')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '保存更改' }))
    expect(mocks.settingSave).not.toHaveBeenCalled()
  })

  it('falls back to raw JSON textarea + error banner on malformed s3_buckets JSON and allows repair', async () => {
    mocks.settingList.mockResolvedValueOnce(ok(s3Items('{bad')))
    render(() => <SettingsPage group="s3" />)

    expect(await screen.findByText(/存储桶 JSON 格式无效/)).toBeTruthy()
    const ta = screen.getByLabelText('S3 存储桶列表') as HTMLTextAreaElement
    expect(ta.tagName).toBe('TEXTAREA')
    expect(ta.value).toBe('{bad')

    // Repair JSON -> switches back to table and saves cleanly
    fireEvent.input(ta, { target: { value: '[{"name":"fixed","path":"/ok"}]' } })
    await waitFor(() => expect((screen.getByLabelText('桶名称') as HTMLInputElement).value).toBe('fixed'))
    fireEvent.click(screen.getByRole('button', { name: '保存更改' }))
    await waitFor(() => expect(mocks.settingSave).toHaveBeenCalledTimes(1))
    expect(JSON.parse(mocks.settingSave.mock.calls[0]?.[0]?.[0]?.value)).toEqual([{ name: 'fixed', path: '/ok' }])
  })

  it('generates S3 key pair into both draft fields and marks form dirty', async () => {
    render(() => <SettingsPage group="s3" />)
    await screen.findByText(/修改 S3 配置后需重启 OpenList 生效/)

    const akInput = screen.getByLabelText('S3 访问密钥 ID（Access Key ID）') as HTMLInputElement
    const skInput = screen.getByLabelText('S3 访问私钥（Secret Access Key）') as HTMLInputElement
    const saveBtn = screen.getByRole('button', { name: '保存更改' }) as HTMLButtonElement
    expect(saveBtn.disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: '生成密钥对' }))
    expect(akInput.value).toHaveLength(20)
    expect(skInput.value).toHaveLength(40)
    expect(akInput.value).not.toBe('old-ak')
    expect(skInput.value).not.toBe('old-sk')
    expect(saveBtn.disabled).toBe(false)
  })
})
