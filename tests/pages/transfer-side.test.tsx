import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  admin: true,
}))

vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  isAdmin: () => state.admin,
}))

import { TransferSide } from '~/pages/transfer/TransferSide'
import { initRouter, loc } from '~/state/router'

beforeEach(() => {
  history.replaceState(null, '', '/@transfer')
  initRouter('/')
  state.admin = true
})

afterEach(() => {
  cleanup()
})

describe('TransferSide downloaders section', () => {
  const defaultValues = {
    aria2_uri: 'http://localhost:6800/jsonrpc',
    qbittorrent_url: 'http://admin:adminadmin@localhost:8080/',
    transmission_uri: 'http://localhost:9091/transmission/rpc',
  }

  it('shows the admin Downloaders section with aria2, qBittorrent, Transmission and settings link', () => {
    const { container } = render(() => (
      <TransferSide active="all" ready={new Set(['SimpleHttp'])} values={defaultValues} />
    ))
    expect(container.textContent).toContain('下载器')
    expect(container.textContent).toContain('管理员')

    const links = [...container.querySelectorAll<HTMLAnchorElement>('.tr-dl-item')]
    expect(links.map((a) => a.textContent)).toEqual([
      expect.stringContaining('aria2'),
      expect.stringContaining('qBittorrent'),
      expect.stringContaining('Transmission'),
    ])
    for (const a of links) {
      expect(a.querySelector('.dot.hollow')).not.toBeNull()
      expect(a.textContent).toContain('未就绪')
    }
    expect(container.textContent).not.toContain('115 云盘')

    const settingsLink = screen.getByRole('link', { name: /下载器设置/ }) as HTMLAnchorElement
    expect(settingsLink.getAttribute('href')).toBe('/@transfer/downloaders')

    fireEvent.click(links[0]!)
    expect(loc().path).toBe('/@transfer/downloaders')
    expect(loc().query.get('tool')).toBe('aria2')
  })

  it('lists cloud tools such as 115 Cloud only when configured', () => {
    const { container } = render(() => (
      <TransferSide
        active="all"
        ready={new Set(['aria2', '115 Cloud'])}
        values={{ ...defaultValues, '115_temp_dir': '/115/tmp' }}
      />
    ))
    const links = [...container.querySelectorAll<HTMLAnchorElement>('.tr-dl-item')]
    expect(links).toHaveLength(4)
    expect(links[0]!.querySelector('.dot.hollow')).toBeNull()
    expect(links[0]!.textContent).toContain('已就绪')
    expect(links[3]!.textContent).toContain('115 云盘')
    expect(links[3]!.textContent).toContain('已就绪')
  })

  it('hides the Downloaders section for non-admins', () => {
    state.admin = false
    const { container } = render(() => (
      <TransferSide active="all" ready={new Set()} values={defaultValues} />
    ))
    expect(container.textContent).not.toContain('下载器设置')
    expect(container.querySelectorAll('.tr-dl-item')).toHaveLength(0)
  })
})
