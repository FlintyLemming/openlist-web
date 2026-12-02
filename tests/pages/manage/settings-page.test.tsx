import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SettingItem } from '~/api/admin'
import type { SettingGroupSlug } from '~/shell/nav'

const api = vi.hoisted(() => ({
  settingList: vi.fn(), settingGet: vi.fn(), settingSave: vi.fn(),
  settingDelete: vi.fn(), settingDefault: vi.fn(), refreshPublicSettings: vi.fn(),
}))

vi.mock('~/api/admin', async (orig) => ({
  ...(await orig<object>()),
  settingList: (...a: unknown[]) => api.settingList(...a), settingGet: (...a: unknown[]) => api.settingGet(...a),
  settingSave: (...a: unknown[]) => api.settingSave(...a), settingDelete: (...a: unknown[]) => api.settingDelete(...a),
  settingDefault: (...a: unknown[]) => api.settingDefault(...a),
}))

vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  account: () => '1\nadmin\n/',
  refreshPublicSettings: (...a: unknown[]) => api.refreshPublicSettings(...a),
}))

import { setLocale } from '~/i18n'
import { confirmLeave, setDirtyGuard } from '~/pages/manage/context'
import { ensureManageDict } from '~/pages/manage/i18n'
import { ensureSettingDict } from '~/pages/manage/settings/dict'
import { SettingForm } from '~/pages/manage/settings/SettingForm'
import SettingsPage from '~/pages/manage/settings/SettingsPage'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const mk = (o: Partial<SettingItem> & { key: string }): SettingItem => ({
  value: '', help: '', type: 'string', options: '', group: 1, flag: 0, index: 0, ...o,
})

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureManageDict('zh-CN')
  await ensureSettingDict('zh-CN')
})

beforeEach(() => {
  api.settingList.mockReset().mockResolvedValue(ok([]))
  api.settingGet.mockReset().mockResolvedValue(ok(mk({ key: 'token', value: 'tok-123', group: 4 })))
  api.settingSave.mockReset().mockResolvedValue(ok(null))
  api.settingDelete.mockReset().mockResolvedValue(ok(null))
  api.settingDefault.mockReset().mockResolvedValue(ok([]))
  api.refreshPublicSettings.mockReset().mockResolvedValue(true)
  setDirtyGuard(null)
})

afterEach(async () => {
  cleanup()
  setDirtyGuard(null)
  await setLocale('zh-CN')
})

describe('SettingsPage & SettingForm', () => {
  it('maps all 9 setting group slugs to backend group numbers 1,2,3,4,7,8,9,10,11', async () => {
    const cases: [SettingGroupSlug, number][] = [
      ['site', 1], ['style', 2], ['preview', 3], ['global', 4], ['sso', 7],
      ['ldap', 8], ['s3', 9], ['ftp', 10], ['traffic', 11],
    ]
    for (const [slug, group] of cases) {
      api.settingList.mockClear()
      const r = render(() => <SettingsPage group={slug} />)
      await waitFor(() => expect(api.settingList).toHaveBeenCalledWith(group))
      r.unmount()
    }
  })

  it('renders string/number/bool/select/text, readonly flag=2, collapsible deprecated flag=3, and secret toggle', async () => {
    api.settingList.mockResolvedValueOnce(
      ok([
        mk({ key: 'version', value: 'v4.2.10', type: 'string', flag: 2, index: 0 }),
        mk({ key: 'site_title', value: 'OpenList', type: 'string', flag: 0, index: 1, help: 'Site title help' }),
        mk({ key: 'default_page_size', value: '30', type: 'number', flag: 0, index: 2 }),
        mk({ key: 'allow_indexed', value: 'false', type: 'bool', flag: 0, index: 3 }),
        mk({ key: 'pagination_type', value: 'all', type: 'select', options: 'all,pagination,load_more,auto_load_more', flag: 0, index: 4 }),
        mk({ key: 'announcement', value: 'Hello', type: 'text', flag: 0, index: 5 }),
        mk({ key: 'main_color', value: '#1890ff', type: 'string', flag: 0, index: 6 }),
        mk({ key: 'sso_client_secret', value: 'sec-1', type: 'string', group: 7, flag: 1, index: 7 }),
        mk({ key: 'ldap_manager_password', value: 'sec-2', type: 'string', group: 8, flag: 1, index: 8 }),
        mk({ key: 's3_secret_access_key', value: 'sec-3', type: 'string', group: 9, flag: 1, index: 9 }),
        mk({ key: 'legacy_old_key', value: 'x', type: 'string', flag: 3, index: 10 }),
      ]),
    )

    render(() => <SettingForm group={1} />)

    const versionInput = (await screen.findByLabelText('后端版本')) as HTMLInputElement
    expect(versionInput.disabled).toBe(true)
    expect(versionInput.value).toBe('v4.2.10')

    const titleInput = screen.getByLabelText('站点标题') as HTMLInputElement
    expect(titleInput.type).toBe('text')
    expect(screen.getByText('Site title help')).toBeTruthy()

    const pageSize = screen.getByLabelText('默认每页数量') as HTMLInputElement
    expect(pageSize.type).toBe('number')

    const allowIndexed = screen.getByRole('switch', { name: '允许搜索引擎收录' }) as HTMLInputElement
    expect(allowIndexed.checked).toBe(false)

    const pagination = screen.getByLabelText('分页方式') as HTMLSelectElement
    expect(pagination.tagName).toBe('SELECT')
    expect([...pagination.options].map((o) => o.value)).toEqual(['all', 'pagination', 'load_more', 'auto_load_more'])

    const announcement = screen.getByLabelText('站点公告') as HTMLTextAreaElement
    expect(announcement.tagName).toBe('TEXTAREA')

    expect(screen.getByText(/本前端不使用此项/)).toBeTruthy()

    // Secret fields masked by default and toggleable
    const ssoSecret = screen.getByLabelText('客户端密钥（Client Secret）') as HTMLInputElement
    const ldapPwd = screen.getByLabelText('管理员密码') as HTMLInputElement
    const s3Secret = screen.getByLabelText('S3 访问私钥（Secret Access Key）') as HTMLInputElement
    expect(ssoSecret.type).toBe('password')
    expect(ldapPwd.type).toBe('password')
    expect(s3Secret.type).toBe('password')

    const showBtns = screen.getAllByRole('button', { name: '显示' })
    fireEvent.click(showBtns[0]!)
    expect(ssoSecret.type).toBe('text')
    fireEvent.click(screen.getByRole('button', { name: '隐藏' }))
    expect(ssoSecret.type).toBe('password')

    // Deprecated item hidden from main form until expanded, then deletable via settingDelete
    expect(screen.queryByText('legacy_old_key')).toBeNull()
    const depToggle = screen.getByRole('button', { name: /已弃用的设置/ })
    fireEvent.click(depToggle)
    expect(await screen.findByText('legacy_old_key')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '删除' }))
    const dialog = await screen.findByRole('dialog')
    const confirmBtn = dialog.querySelector<HTMLButtonElement>('.dlg-foot .btn.danger')!
    fireEvent.click(confirmBtn)
    await waitFor(() => expect(api.settingDelete).toHaveBeenCalledWith('legacy_old_key'))
    await waitFor(() => expect(screen.queryByText('legacy_old_key')).toBeNull())
  })

  it('submits only changed items preserving full SettingItem including index and refreshes public settings', async () => {
    const items = [
      mk({ key: 'version', value: 'v4.2.10', flag: 2, index: 0 }),
      mk({ key: 'site_title', value: 'OpenList', help: 'Title', type: 'string', group: 1, flag: 0, index: 7 }),
      mk({ key: 'allow_indexed', value: 'false', type: 'bool', group: 1, flag: 0, index: 8 }),
    ]
    api.settingList.mockResolvedValueOnce(ok(items))
    const onSaved = vi.fn()

    render(() => <SettingForm group={1} onSaved={onSaved} />)

    const titleInput = (await screen.findByLabelText('站点标题')) as HTMLInputElement
    const saveBtn = screen.getByRole('button', { name: '保存更改' }) as HTMLButtonElement
    expect(saveBtn.disabled).toBe(true)

    fireEvent.input(titleInput, { target: { value: 'My OpenList' } })
    expect(saveBtn.disabled).toBe(false)

    fireEvent.click(saveBtn)
    await waitFor(() => expect(api.settingSave).toHaveBeenCalledTimes(1))
    expect(api.settingSave).toHaveBeenCalledWith([{ ...items[1], value: 'My OpenList' }])
    await waitFor(() => expect(api.refreshPublicSettings).toHaveBeenCalledTimes(1))
    expect(onSaved).toHaveBeenCalledWith([{ ...items[1], value: 'My OpenList' }])
    expect(saveBtn.disabled).toBe(true)
  })

  it('fills defaults from POST settingDefault without saving immediately', async () => {
    api.settingList.mockResolvedValueOnce(ok([
      mk({ key: 'version', value: 'v4.2.10', flag: 2, index: 0 }),
      mk({ key: 'site_title', value: 'Custom Title', group: 1, flag: 0, index: 1 }),
    ]))
    api.settingDefault.mockResolvedValueOnce(ok([
      mk({ key: 'version', value: 'v4.2.10', flag: 2, index: 0 }),
      mk({ key: 'site_title', value: 'OpenList', group: 1, flag: 0, index: 1 }),
    ]))

    render(() => <SettingForm group={1} />)
    const titleInput = (await screen.findByLabelText('站点标题')) as HTMLInputElement
    const saveBtn = screen.getByRole('button', { name: '保存更改' }) as HTMLButtonElement
    expect(saveBtn.disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: '恢复默认' }))
    await waitFor(() => expect(api.settingDefault).toHaveBeenCalledWith(1))
    expect(titleInput.value).toBe('OpenList')
    expect(api.settingSave).not.toHaveBeenCalled()
    expect(saveBtn.disabled).toBe(false)
  })

  it('prompts via confirmDialog on confirmLeave when dirty and blocks if canceled', async () => {
    api.settingList.mockResolvedValueOnce(ok([mk({ key: 'site_title', value: 'OpenList', group: 1, flag: 0, index: 1 })]))
    const { unmount } = render(() => <SettingForm group={1} />)
    const titleInput = (await screen.findByLabelText('站点标题')) as HTMLInputElement

    expect(await confirmLeave()).toBe(true)
    fireEvent.input(titleInput, { target: { value: 'Dirty Title' } })

    const p1 = confirmLeave()
    const dlg1 = await screen.findByRole('dialog')
    fireEvent.click(dlg1.querySelector<HTMLButtonElement>('.dlg-foot .btn:not(.danger)')!)
    expect(await p1).toBe(false)

    const p2 = confirmLeave()
    const dlg2 = await screen.findByRole('dialog')
    fireEvent.click(dlg2.querySelector<HTMLButtonElement>('.dlg-foot .btn.danger')!)
    expect(await p2).toBe(true)

    const ev = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)

    unmount()
    expect(await confirmLeave()).toBe(true)
  })

  it('supports header/footer/renderField/validate extension slots for Task 36/37 consumers', async () => {
    api.settingList.mockResolvedValueOnce(ok([
      mk({ key: 's3_access_key_id', value: 'old', group: 9, flag: 1, index: 0 }),
      mk({ key: 's3_buckets', value: '[]', group: 9, flag: 1, index: 2 }),
    ]))
    const validate = vi.fn().mockReturnValueOnce('Invalid buckets').mockReturnValueOnce(null)

    render(() => (
      <SettingForm
        group={9}
        header={(ctx) => <button type="button" onClick={() => ctx.setValue('s3_access_key_id', 'new-key')}>Generate</button>}
        footer={() => <div>Custom footer</div>}
        renderField={{
          s3_buckets: (item, ctx) => (
            <input aria-label="Custom buckets" value={ctx.valueOf(item.key)} onInput={(e) => ctx.setValue(item.key, e.currentTarget.value)} />
          ),
        }}
        validate={validate}
      />
    ))

    const genBtn = await screen.findByRole('button', { name: 'Generate' })
    expect(screen.getByText('Custom footer')).toBeTruthy()
    expect(screen.getByLabelText('Custom buckets')).toBeTruthy()

    fireEvent.click(genBtn)
    const saveBtn = screen.getByRole('button', { name: '保存更改' }) as HTMLButtonElement
    expect(saveBtn.disabled).toBe(false)

    // First submit blocked by validate: renders alert and scrolls it into view
    const scrollSpy = vi.fn()
    Element.prototype.scrollIntoView = scrollSpy
    fireEvent.click(saveBtn)
    expect((await screen.findByRole('alert')).textContent).toContain('Invalid buckets')
    expect(api.settingSave).not.toHaveBeenCalled()
    await waitFor(() => expect(scrollSpy).toHaveBeenCalled())
    delete (Element.prototype as Partial<Element>).scrollIntoView

    // Second submit succeeds
    fireEvent.click(saveBtn)
    await waitFor(() => expect(api.settingSave).toHaveBeenCalledTimes(1))
    expect(api.settingSave.mock.calls[0]?.[0]?.[0]?.value).toBe('new-key')
  })

  it('does not transiently mount incoming group header over previous items when switching groups', async () => {
    let resolveG4!: (v: ReturnType<typeof ok<SettingItem[]>>) => void
    api.settingList.mockImplementation((g: number) =>
      g === 1 ? Promise.resolve(ok([mk({ key: 'site_title', value: 'OpenList', group: 1 })]))
        : new Promise((res) => { resolveG4 = res }),
    )
    const [grp, setGrp] = createSignal<SettingGroupSlug>('site')
    const { container } = render(() => <SettingsPage group={grp()} />)
    await screen.findByLabelText('站点标题')

    let tokenCardMounts = 0
    const mo = new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.addedNodes) {
        if (n instanceof HTMLElement && n.textContent?.includes('API 令牌')) tokenCardMounts++
      }
    })
    mo.observe(container, { childList: true, subtree: true })

    setGrp('global')
    await Promise.resolve()
    expect(tokenCardMounts).toBe(0)
    expect(api.settingGet).not.toHaveBeenCalled()
    expect(screen.queryByLabelText('站点标题')).toBeNull()

    resolveG4(ok([mk({ key: 'version', value: 'v4.2.10', group: 4, flag: 2 })]))
    await waitFor(() => expect(api.settingGet).toHaveBeenCalledTimes(1))
    expect(tokenCardMounts).toBe(1)
    expect(api.settingGet).toHaveBeenCalledWith('token')
    mo.disconnect()
  })

  it('renders localized setting help across zh-CN and en and falls back to item.help for unmapped keys', async () => {
    api.settingList.mockResolvedValueOnce(
      ok([
        mk({ key: 'ignore_paths', value: '', type: 'text', group: 6, index: 0, help: 'one path per line' }),
        mk({ key: 'multipart_chunk_size', value: '10', type: 'number', group: 11, index: 1, help: '' }),
        mk({ key: 'site_title', value: 'OpenList', type: 'string', group: 1, index: 2, help: 'Custom server help' }),
      ]),
    )

    render(() => <SettingForm group={6} />)

    expect(await screen.findByText('每行一个路径')).toBeTruthy()
    expect(screen.queryByText('one path per line')).toBeNull()
    expect(screen.getByText(/分片上传的单片大小/)).toBeTruthy()
    expect(screen.getByText('Custom server help')).toBeTruthy()

    await ensureSettingDict('en')
    await ensureManageDict('en')
    await setLocale('en')

    expect(await screen.findByText('one path per line')).toBeTruthy()
    expect(screen.queryByText('每行一个路径')).toBeNull()
    expect(screen.getByText(/chunk size of multipart upload in MB/)).toBeTruthy()
    expect(screen.getByText('Custom server help')).toBeTruthy()
  })
})
