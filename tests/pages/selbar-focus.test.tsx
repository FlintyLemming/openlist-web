import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const api = vi.hoisted(() => ({ fsList: vi.fn(), fsGet: vi.fn(), fsDirs: vi.fn(), fsRemove: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => ({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }),
  can: () => true,
  token: () => 'tok',
}))

import { FilePage } from '~/pages/files/FilePage'
import { forgetTaps, setTouchSelecting } from '~/pages/files/touch'
import { initRouter } from '~/state/router'
import { dispatchSel } from '~/state/selection'
import { closeMenu } from '~/ui/Menu'

const file = (name: string): Obj => ({ name, size: 5, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: 4 })
let names: string[] = []

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  names = ['x.txt', 'y.txt']
  api.fsList.mockImplementation(async () => {
    const content = names.map(file)
    return { code: 200, message: '', data: { content, total: content.length, readme: '', header: '', write: true, provider: 'Local' } }
  })
  api.fsDirs.mockResolvedValue({ code: 200, message: '', data: [] })
  api.fsGet.mockResolvedValue({ code: 200, message: '', data: { ...file('a'), is_dir: true, raw_url: '', readme: '', header: '', provider: 'Local', related: null } })
  api.fsRemove.mockImplementation(async (_dir: string, gone: string[]) => {
    names = names.filter((n) => !gone.includes(n))
    return { code: 200, message: '', data: null }
  })
  history.replaceState(null, '', '/a')
  initRouter('/')
})
afterEach(() => {
  cleanup()
  closeMenu()
  setTouchSelecting(false)
  forgetTaps()
  vi.restoreAllMocks()
})

const list = () => document.querySelector<HTMLElement>('.ft')!
const barButton = (name: string) => within(document.querySelector<HTMLElement>('.selbar')!).getByRole('button', { name })
const touch = { pointerType: 'touch', pointerId: 1, clientX: 5, clientY: 5 }
/** A finger on a button: the browser focuses it on the mousedown that follows the touch, unless that is prevented. */
function tap(el: HTMLElement) {
  fireEvent.pointerDown(el, touch)
  fireEvent.pointerUp(el, touch)
  if (fireEvent.mouseDown(el)) el.focus()
  fireEvent.mouseUp(el)
  fireEvent.click(el)
}

/** A touch laptop in multi-select on /a: x.txt selected after a long press, which left focus on the list. */
async function selecting() {
  render(() => <FilePage />)
  await screen.findByText('x.txt')
  dispatchSel({ t: 'click', name: 'x.txt' })
  setTouchSelecting(true)
  list().focus()
  expect(document.querySelector('.selbar')).not.toBeNull()
}
/** 删除 in the open sheet, then the red 删除 of the confirm dialog with Enter; the bar goes once x.txt is gone. */
async function deleteFromSheet() {
  fireEvent.click(within(screen.getByRole('menu')).getByText('删除'))
  fireEvent.keyDown(await screen.findByRole('dialog', { name: '删除' }), { key: 'Enter' })
  await waitFor(() => expect(screen.queryByText('x.txt')).toBeNull())
  await waitFor(() => expect(document.querySelector('.selbar')).toBeNull())
  expect(api.fsRemove).toHaveBeenCalledWith('/a', ['x.txt'])
}

describe('the selection bar leaves focus on the file list (T15 carry-over)', () => {
  it('a tap on 更多 does not take focus from the list: after 删除 the list keys still work', async () => {
    await selecting()
    tap(barButton('更多'))
    await deleteFromSheet()
    await waitFor(() => expect(document.activeElement).toBe(list()))
  })

  it('from the keyboard: when the bar goes while one of its buttons has focus, focus moves to the list, not <body>', async () => {
    await selecting()
    const more = barButton('更多')
    more.focus()
    fireEvent.click(more, { detail: 0 }) // Enter on the focused button
    await deleteFromSheet()
    await waitFor(() => expect(document.activeElement).toBe(list()))
  })

  it('全选 and × keep focus on the list too, and 全选 toggles to 取消全选 when all are selected', async () => {
    await selecting()
    tap(barButton('全选'))
    expect(document.activeElement).toBe(list())
    const deselect = barButton('取消全选')
    expect(deselect).toBeTruthy()
    tap(deselect)
    expect(document.querySelector('.selbar')).toBeNull()
    expect(document.activeElement).toBe(list())

    // Entering again and closing via × still works
    dispatchSel({ t: 'click', name: 'x.txt' })
    setTouchSelecting(true)
    tap(screen.getByRole('button', { name: '取消' }))
    expect(document.querySelector('.selbar')).toBeNull()
    expect(document.activeElement).toBe(list())
  })
})
