import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const api = vi.hoisted(() => ({ fsList: vi.fn(), fsGet: vi.fn(), fsDirs: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => ({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }),
  can: () => true,
  token: () => 'tok',
}))
vi.mock('~/ui/Markdown', () => ({ Markdown: (p: { source: string }) => <div class="md"><p>{p.source}</p></div> }))

import { FilePage } from '~/pages/files/FilePage'
import { clearClip, clip } from '~/state/clipboard'
import { initRouter } from '~/state/router'
import { sel } from '~/state/selection'
import { closeMenu } from '~/ui/Menu'

const file = (name: string): Obj => ({ name, size: 5, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: 4 })

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  api.fsList.mockResolvedValue({
    code: 200, message: '',
    data: { content: [file('x.txt'), file('y.txt')], total: 2, readme: '解压密码：abc123', header: 'HEADERTEXT', write: true, provider: 'Local' },
  })
  api.fsDirs.mockResolvedValue({ code: 200, message: '', data: [] })
  api.fsGet.mockResolvedValue({ code: 200, message: '', data: { ...file('a'), is_dir: true, raw_url: '', readme: '', header: '', provider: 'Local', related: null } })
  clearClip()
  history.replaceState(null, '', '/a')
  initRouter('/')
})
afterEach(() => {
  cleanup()
  closeMenu()
  getSelection()?.removeAllRanges()
  vi.restoreAllMocks()
})

const list = () => document.querySelector<HTMLElement>('.ft')!
/** Selects the text of `el` the way a mouse drag does; focus goes to the list, the nearest focusable ancestor. */
function selectText(el: Element, collapsed = false) {
  list().focus() // first: jsdom (unlike browsers) moves the selection into an element focused by script
  const r = document.createRange()
  r.selectNodeContents(el)
  if (collapsed) r.collapse(true)
  getSelection()!.removeAllRanges()
  getSelection()!.addRange(r)
}
const key = (k: string) => fireEvent.keyDown(list(), { key: k, ctrlKey: true }) // false: default prevented

describe('text in the folder readme and header can be copied (F11)', () => {
  it('Ctrl+C on selected readme text is the browser copy, not the file copy', async () => {
    render(() => <FilePage />)
    const p = await screen.findByText('解压密码：abc123')
    selectText(p)
    expect(key('c')).toBe(true)
    expect(clip()).toBeNull()
    selectText(screen.getByText('HEADERTEXT'))
    expect(key('c')).toBe(true)
  })

  it('Ctrl+A after a click in the readme is the browser one; the files stay unselected', async () => {
    render(() => <FilePage />)
    selectText(await screen.findByText('解压密码：abc123'), true)
    expect(key('a')).toBe(true)
    expect(sel().selected.size).toBe(0)
  })

  it('right-click on readme or header text keeps the browser menu (Copy, Copy link)', async () => {
    render(() => <FilePage />)
    expect(fireEvent.contextMenu(await screen.findByText('解压密码：abc123'))).toBe(true)
    expect(fireEvent.contextMenu(screen.getByText('HEADERTEXT'))).toBe(true)
    expect(document.querySelector('[role=menu]')).toBeNull()
    expect(fireEvent.contextMenu(document.querySelector('.fv')!)).toBe(false) // the blank area still has the folder menu
  })

  it('once the list is used again the shortcuts act on files', async () => {
    render(() => <FilePage />)
    selectText(await screen.findByText('解压密码：abc123'))
    fireEvent.mouseDown(screen.getByText('x.txt'))
    fireEvent.click(screen.getByText('x.txt'))
    expect(getSelection()!.rangeCount).toBe(0) // pressing a row drops the readme text selection
    expect(key('c')).toBe(false)
    expect(clip()).toMatchObject({ mode: 'copy', names: ['x.txt'] })
    selectText(screen.getByText('解压密码：abc123'), true)
    fireEvent.keyDown(list(), { key: 'ArrowDown' }) // keys that move in the list leave the readme
    expect(key('a')).toBe(false)
    expect(sel().selected.size).toBe(2)
  })
})
