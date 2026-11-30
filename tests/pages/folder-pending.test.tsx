import { cleanup, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('~/state/session', async (orig) => ({ ...(await orig<object>()), can: () => true }))
const enqueue = vi.hoisted(() => vi.fn())
vi.mock('~/state/uploads', () => ({ uploadQueue: { enqueue } }))
vi.mock('~/pages/files/upload/pick', () => ({ filesFromDrop: async () => [new File(['x'], 'x.txt')] }))

import { setPageFolder } from '~/pages/files/location'
import { Toolbar } from '~/pages/files/Toolbar'
import { DropZone } from '~/pages/files/upload/DropZone'
import { initRouter } from '~/state/router'

beforeEach(() => {
  history.replaceState(null, '', '/a/sub')
  initRouter('/')
  setPageFolder(null) // a fresh load: /fs/get has not answered yet
  enqueue.mockClear()
})
afterEach(() => {
  cleanup()
  setPageFolder(null)
})

describe('while the address is being resolved', () => {
  it('keeps 上传 and 新增 in place, greyed, until the folder is known (no buttons popping in)', () => {
    render(() => <Toolbar open={vi.fn()} />)
    const upload = screen.getByRole('button', { name: '上传' }) as HTMLButtonElement
    const add = screen.getByRole('button', { name: '新增' }) as HTMLButtonElement
    expect([upload.disabled, add.disabled]).toEqual([true, true])
    setPageFolder('/a/sub')
    expect([upload.disabled, add.disabled]).toEqual([false, false])
  })

  it('refuses dropped files until the folder is known, then uploads them there', async () => {
    render(() => <DropZone />)
    const drag = (type: string) => {
      const e = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperty(e, 'dataTransfer', { value: { types: ['Files'], items: [], dropEffect: '' } })
      window.dispatchEvent(e)
    }
    drag('dragenter')
    expect(document.querySelector('.drop-layer')).toBeNull()
    drag('drop')
    await Promise.resolve()
    expect(enqueue).not.toHaveBeenCalled()
    setPageFolder('/a/sub')
    drag('dragenter')
    expect(document.querySelector('.drop-layer')).not.toBeNull()
    drag('drop')
    await vi.waitFor(() => expect(enqueue).toHaveBeenCalledWith([expect.any(File)], '/a/sub', expect.any(Object)))
  })
})
