import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  settingGet: vi.fn(),
  settingResetToken: vi.fn(),
  copyText: vi.fn(),
}))

vi.mock('~/api/admin', async (orig) => ({
  ...(await orig<object>()),
  settingGet: (...a: unknown[]) => mocks.settingGet(...a),
  settingResetToken: (...a: unknown[]) => mocks.settingResetToken(...a),
}))

vi.mock('~/lib/copytext', () => ({
  copyText: (...a: unknown[]) => mocks.copyText(...a),
}))

vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  account: () => '1\nadmin\n/',
}))

import { setLocale } from '~/i18n'
import { ensureManageDict } from '~/pages/manage/i18n'
import { ApiTokenCard } from '~/pages/manage/settings/ApiTokenCard'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureManageDict('zh-CN')
})

beforeEach(() => {
  mocks.settingGet.mockReset().mockResolvedValue(
    ok({ key: 'token', value: 'openlist-secret-token-123', help: '', type: 'string', options: '', group: 0, flag: 1, index: 0 }),
  )
  mocks.settingResetToken.mockReset().mockResolvedValue(ok('openlist-rotated-token-999'))
  mocks.copyText.mockReset().mockResolvedValue(true)
})

afterEach(() => {
  cleanup()
})

describe('ApiTokenCard', () => {
  it('fetches token on mount, masks by default, toggles reveal, and copies real token while masked', async () => {
    const { container } = render(() => <ApiTokenCard />)

    await waitFor(() => expect(mocks.settingGet).toHaveBeenCalledWith('token'))
    const copyBtn = (await screen.findByRole('button', { name: '复制' })) as HTMLButtonElement
    await waitFor(() => expect(copyBtn.disabled).toBe(false))

    // Masked by default — plaintext token is not exposed in DOM
    expect(container.textContent).not.toContain('openlist-secret-token-123')

    // Copy passes real token even while masked
    fireEvent.click(copyBtn)
    await waitFor(() => expect(mocks.copyText).toHaveBeenCalledWith('openlist-secret-token-123'))

    // Reveal shows real token, hide masks again
    fireEvent.click(screen.getByRole('button', { name: '显示' }))
    expect(screen.getByText('openlist-secret-token-123')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '隐藏' }))
    expect(container.textContent).not.toContain('openlist-secret-token-123')
  })

  it('requires danger confirmDialog before calling settingResetToken and updates token on confirm', async () => {
    render(() => <ApiTokenCard />)
    await waitFor(() => expect(mocks.settingGet).toHaveBeenCalledWith('token'))

    const resetBtn = screen.getByRole('button', { name: '重置令牌' })

    // Cancel confirmation -> no request
    fireEvent.click(resetBtn)
    const dlg1 = await screen.findByRole('dialog')
    fireEvent.click(dlg1.querySelector<HTMLButtonElement>('.dlg-foot .btn:not(.danger)')!)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(mocks.settingResetToken).not.toHaveBeenCalled()

    // Confirm -> calls settingResetToken and updates displayed token
    fireEvent.click(resetBtn)
    const dlg2 = await screen.findByRole('dialog')
    fireEvent.click(dlg2.querySelector<HTMLButtonElement>('.dlg-foot .btn.danger')!)
    await waitFor(() => expect(mocks.settingResetToken).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: '显示' }))
    expect(await screen.findByText('openlist-rotated-token-999')).toBeTruthy()
  })
})
