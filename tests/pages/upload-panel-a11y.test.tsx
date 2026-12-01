import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'

// F43: each row's buttons say which upload they act on, and focus never drops to <body> when the button it was on goes.
const uploadFile = vi.hoisted(() => vi.fn())
vi.mock('~/api/multipart', () => ({ uploadFile }))
vi.mock('~/pages/files/ops', async (orig) => ({ ...(await orig<object>()), refreshDirs: vi.fn() }))

import { UploadPanel } from '~/pages/files/upload/UploadPanel'
import { uploadQueue } from '~/state/uploads'
import { setFocusHome } from '~/ui/focus'

let undoHome: (() => void) | undefined
afterEach(() => {
  cleanup()
  uploadQueue.reset()
  undoHome?.()
  document.body.innerHTML = ''
})

const opts = { overwrite: false, asTask: false }
const enqueue = (...names: string[]) => uploadQueue.enqueue(names.map((n) => ({ file: new File(['x'], n), relPath: n })), '/d', opts)
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
/** Focus on `b`, then the click a keyboard Enter makes. */
const press = (b: HTMLElement) => {
  b.focus()
  fireEvent.click(b)
}

describe('upload rows name their buttons and progress', () => {
  it('取消 / 重试 / 移除 carry the file name; the bar is named after the file', async () => {
    uploadFile.mockImplementation(() => new Promise(() => {}))
    render(() => <UploadPanel />)
    enqueue('a.txt', 'b.txt')
    await waitFor(() => expect(button('取消 a.txt')).toBeTruthy())
    expect(button('取消 b.txt').title).toBe('取消') // the tooltip stays short
    expect(screen.getAllByRole('progressbar').map((p) => p.getAttribute('aria-label'))).toEqual(['a.txt', 'b.txt'])
  })
})

describe('focus stays in the panel when its button goes away', () => {
  it('取消 hands focus to the row’s 重试, and 重试 back to its 取消', async () => {
    uploadFile.mockImplementation(() => new Promise(() => {}))
    render(() => <UploadPanel />)
    enqueue('a.txt', 'b.txt')
    press(await waitFor(() => button('取消 a.txt')))
    expect(document.activeElement).toBe(button('重试 a.txt'))
    press(button('重试 a.txt'))
    await waitFor(() => expect(document.activeElement).toBe(button('取消 a.txt')))
  })

  it('移除 leaves focus on the row that takes its place, or moves to the panel when it was the last row', async () => {
    uploadFile.mockImplementation(async (f: File) => {
      throw new Error(`no ${f.name}`)
    })
    render(() => <UploadPanel />)
    enqueue('a.txt', 'b.txt', 'c.txt')
    await waitFor(() => expect(screen.getByText('no c.txt')).toBeTruthy())
    press(button('移除 a.txt'))
    expect(document.activeElement).toBe(button('移除 b.txt')) // the same place, now the next row's
    press(button('移除 c.txt'))
    expect(document.activeElement).toBe(document.querySelector('.up-head button'))
  })

  it('清除已完成: to the panel’s own button while rows are left, to the file list once the panel is gone', async () => {
    const list = document.createElement('div')
    list.tabIndex = 0
    document.body.append(list)
    undoHome = setFocusHome(() => list)
    uploadFile.mockImplementation(async (f: File) => {
      if (f.name === 'bad.txt') throw new Error('refused')
    })
    render(() => <UploadPanel />)
    enqueue('ok.txt', 'bad.txt')
    await waitFor(() => expect(screen.getByText('refused')).toBeTruthy())
    press(button('清除已完成'))
    expect(document.activeElement).toBe(document.querySelector('.up-head button'))
    press(button('移除 bad.txt'))
    expect(document.querySelector('.up-panel')).toBeNull()
    expect(document.activeElement).toBe(list)
  })
})
