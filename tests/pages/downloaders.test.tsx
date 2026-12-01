import { cleanup, fireEvent, render, waitFor, within } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SettingItem } from '~/api/admin'
import type { User } from '~/api/types'

const mocks = vi.hoisted(() => ({
  settingList: vi.fn(),
  setTool: vi.fn(),
  offlineTools: vi.fn(),
  pickFolder: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  me: { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false } as User | null,
}))

vi.mock('~/api/admin', async (orig) => ({
  ...(await orig<object>()),
  settingList: (...a: unknown[]) => mocks.settingList(...a),
  setTool: (...a: unknown[]) => mocks.setTool(...a),
}))
vi.mock('~/api/offline', async (orig) => ({
  ...(await orig<object>()),
  offlineTools: (...a: unknown[]) => mocks.offlineTools(...a),
}))
vi.mock('~/api/task', async (orig) => ({
  ...(await orig<object>()),
  taskList: vi.fn().mockResolvedValue({ code: 200, message: 'success', data: [] }),
}))
vi.mock('~/ui/FolderPicker', () => ({
  pickFolder: (...a: unknown[]) => mocks.pickFolder(...a),
}))
vi.mock('~/ui/Toast', () => ({
  toast: {
    success: (...a: unknown[]) => mocks.toastSuccess(...a),
    error: (...a: unknown[]) => mocks.toastError(...a),
  },
}))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => mocks.me,
  isAdmin: () => mocks.me?.role === 2,
  account: () => (mocks.me ? `${mocks.me.id}\n${mocks.me.username}\n${mocks.me.base_path}` : ''),
  isGuest: () => false,
  relogin: () => false,
}))

import { Downloaders } from '~/pages/transfer/Downloaders'
import TransferPage from '~/pages/transfer/TransferPage'
import { initRouter } from '~/state/router'
import { tasks } from '~/state/tasks'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const item = (key: string, value: string): SettingItem => ({
  key, value, help: '', type: 'string', options: '', group: 5, flag: 0, index: 0,
})
const defaultGroup5 = (): SettingItem[] => [
  item('123_temp_dir', ''),
  item('aria2_secret', ''),
  item('aria2_uri', 'http://localhost:6800/jsonrpc'),
  item('qbittorrent_seedtime', '0'),
  item('qbittorrent_url', 'http://admin:adminadmin@localhost:8080/'),
  item('transmission_seedtime', '0'),
  item('transmission_uri', 'http://localhost:9091/transmission/rpc'),
]

const cardOf = (c: HTMLElement, name: string): HTMLElement => {
  const el = c.querySelector<HTMLElement>(`.dl-card[data-tool="${name}"]`)
  expect(el, `card ${name}`).toBeTruthy()
  return el!
}

beforeEach(() => {
  history.replaceState(null, '', '/@transfer/downloaders')
  initRouter('/')
  mocks.me = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false }
  mocks.settingList.mockReset().mockResolvedValue(ok(defaultGroup5()))
  mocks.offlineTools.mockReset().mockResolvedValue(ok(['SimpleHttp']))
  mocks.setTool.mockReset().mockResolvedValue(ok('ok'))
  mocks.pickFolder.mockReset().mockResolvedValue(null)
  mocks.toastSuccess.mockReset()
  mocks.toastError.mockReset()
})

afterEach(() => {
  cleanup()
  tasks.reset()
})

describe('Downloaders settings page', () => {
  it('renders a card per tool with its values and state', async () => {
    const { container } = render(() => <Downloaders />)
    await waitFor(() => expect(container.querySelectorAll('.dl-card')).toHaveLength(12))

    const aria = cardOf(container, 'aria2')
    const uriInput = within(aria).getByLabelText('地址') as HTMLInputElement
    expect(uriInput.value).toBe('http://localhost:6800/jsonrpc')
    expect(aria.textContent).toContain('未就绪')
    expect(aria.textContent).toContain('http://localhost:6800/jsonrpc')

    const secretInput = within(aria).getByLabelText('密钥') as HTMLInputElement
    expect(secretInput.type).toBe('password')
    fireEvent.click(within(aria).getByRole('checkbox', { name: '显示' }))
    expect(secretInput.type).toBe('text')

    const c115 = cardOf(container, '115 Cloud')
    expect(c115.textContent).toContain('未配置')
  })

  it('saves through the tool’s own endpoint and reloads the readiness', async () => {
    const onChanged = vi.fn()
    const { container } = render(() => <Downloaders onChanged={onChanged} />)
    await waitFor(() => expect(container.querySelectorAll('.dl-card')).toHaveLength(12))
    mocks.offlineTools.mockClear()
    mocks.settingList.mockClear()

    const qbit = cardOf(container, 'qBittorrent')
    fireEvent.click(within(qbit).getByRole('button', { name: '保存并测试' }))
    await waitFor(() =>
      expect(mocks.setTool).toHaveBeenCalledWith('set_qbit', {
        url: 'http://admin:adminadmin@localhost:8080/',
        seedtime: '0',
      }),
    )
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('ok'))
    expect(mocks.offlineTools).toHaveBeenCalled()
    expect(mocks.settingList).toHaveBeenCalledWith(5)
    expect(onChanged).toHaveBeenCalled()

    mocks.setTool.mockResolvedValueOnce(ok('aria2 version: 1.37.0'))
    const aria = cardOf(container, 'aria2')
    fireEvent.click(within(aria).getByRole('button', { name: '保存并测试' }))
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('aria2 version: 1.37.0'))
  })

  it('a refused save says nothing was saved; a failed test says it was saved anyway', async () => {
    const { container } = render(() => <Downloaders />)
    await waitFor(() => expect(container.querySelectorAll('.dl-card')).toHaveLength(12))

    mocks.setTool.mockResolvedValueOnce({ code: 400, message: 'storage does not exists', data: null })
    fireEvent.click(within(cardOf(container, '115 Cloud')).getByRole('button', { name: '保存并测试' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('未保存：storage does not exists'))

    mocks.setTool.mockResolvedValueOnce({ code: 500, message: 'failed get aria2 version: dial tcp', data: null })
    fireEvent.click(within(cardOf(container, 'aria2')).getByRole('button', { name: '保存并测试' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('已保存，但测试失败：failed get aria2 version: dial tcp'))
  })

  it('picks a temp folder and sends it as an absolute path', async () => {
    mocks.me = { id: 1, username: 'admin', base_path: '/home/u', role: 2, permission: 0x71ff, disabled: false }
    const { container } = render(() => <Downloaders />)
    await waitFor(() => expect(container.querySelectorAll('.dl-card')).toHaveLength(12))

    const c115 = cardOf(container, '115 Cloud')
    mocks.pickFolder.mockResolvedValueOnce('/115网盘/tmp')
    fireEvent.click(within(c115).getByRole('button', { name: '浏览…' }))
    await waitFor(() => expect((within(c115).getByLabelText('临时目录') as HTMLInputElement).value).toBe('/115网盘/tmp'))

    fireEvent.click(within(c115).getByRole('button', { name: '保存并测试' }))
    await waitFor(() => expect(mocks.setTool).toHaveBeenCalledWith('set_115', { temp_dir: '/home/u/115网盘/tmp' }))

    mocks.setTool.mockClear()
    fireEvent.click(within(c115).getByRole('button', { name: '清空' }))
    expect((within(c115).getByLabelText('临时目录') as HTMLInputElement).value).toBe('')
    fireEvent.click(within(c115).getByRole('button', { name: '保存并测试' }))
    await waitFor(() => expect(mocks.setTool).toHaveBeenCalledWith('set_115', { temp_dir: '' }))
  })

  it('?tool=aria2 focuses its card', async () => {
    history.replaceState(null, '', '/@transfer/downloaders?tool=aria2')
    initRouter('/')
    const { container } = render(() => <Downloaders />)
    await waitFor(() => expect(container.querySelectorAll('.dl-card')).toHaveLength(12))
    const aria = cardOf(container, 'aria2')
    const firstInput = within(aria).getByLabelText('地址')
    await waitFor(() => expect(document.activeElement).toBe(firstInput))
  })

  it('TransferPage sub="downloaders" swaps the main pane to Downloaders and updates the sidebar on save', async () => {
    const { container } = render(() => <TransferPage sub="downloaders" />)
    await waitFor(() => expect(container.querySelectorAll('.dl-card')).toHaveLength(12))
    expect(container.querySelector('.tr-bar')).toBeNull()
    expect(container.querySelector('[role="grid"]')).toBeNull()
    const side = container.querySelector('.tr-side')!
    const settingsLink = within(side as HTMLElement).getByRole('link', { name: '下载器设置' })
    expect(settingsLink.classList.contains('on')).toBe(true)
    expect(side.querySelector('.tr-dl-item')!.textContent).toContain('未就绪')

    mocks.offlineTools.mockResolvedValueOnce(ok(['SimpleHttp', 'aria2']))
    fireEvent.click(within(cardOf(container, 'aria2')).getByRole('button', { name: '保存并测试' }))
    await waitFor(() => expect(side.querySelector('.tr-dl-item')!.textContent).toContain('已就绪'))
  })

  it('keeps unsaved user input after a 400 validation error and across saving another card', async () => {
    const { container } = render(() => <Downloaders />)
    await waitFor(() => expect(container.querySelectorAll('.dl-card')).toHaveLength(12))

    const c115 = cardOf(container, '115 Cloud')
    const qbit = cardOf(container, 'qBittorrent')
    const dirInput = within(c115).getByLabelText('临时目录') as HTMLInputElement
    const qbitUrl = within(qbit).getByLabelText('地址') as HTMLInputElement

    fireEvent.input(dirInput, { target: { value: '/本地存储/文档' } })
    fireEvent.input(qbitUrl, { target: { value: 'http://edited:8080/' } })
    expect(dirInput.value).toBe('/本地存储/文档')
    expect(qbitUrl.value).toBe('http://edited:8080/')

    mocks.settingList.mockClear()
    mocks.setTool.mockResolvedValueOnce({ code: 400, message: 'unsupported storage driver', data: null })
    fireEvent.click(within(c115).getByRole('button', { name: '保存并测试' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('未保存：unsupported storage driver'))
    await waitFor(() => expect(mocks.settingList).toHaveBeenCalledWith(5))

    expect(dirInput.value).toBe('/本地存储/文档')
    expect(qbitUrl.value).toBe('http://edited:8080/')

    mocks.settingList.mockClear()
    mocks.setTool.mockResolvedValueOnce(ok('aria2 version: 1.37.0'))
    fireEvent.click(within(cardOf(container, 'aria2')).getByRole('button', { name: '保存并测试' }))
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('aria2 version: 1.37.0'))
    await waitFor(() => expect(mocks.settingList).toHaveBeenCalledWith(5))

    expect(qbitUrl.value).toBe('http://edited:8080/')
  })
})
