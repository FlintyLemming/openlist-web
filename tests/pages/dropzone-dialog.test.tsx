import { cleanup, render, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  enqueue: vi.fn(),
  filesFromDrop: vi.fn(),
}))

vi.mock('~/pages/files/actions', () => ({
  actionById: () => ({ when: () => true }),
}))
vi.mock('~/pages/files/menus', () => ({
  buildCtx: () => ({ dir: '/本地存储' }),
}))
vi.mock('~/pages/files/upload/pick', () => ({
  filesFromDrop: (...a: unknown[]) => mocks.filesFromDrop(...a),
}))
vi.mock('~/state/uploads', () => ({
  uploadQueue: { enqueue: (...a: unknown[]) => mocks.enqueue(...a) },
}))

import { DropZone } from '~/pages/files/upload/DropZone'

function dragEvent(type: string): DragEvent {
  const e = new Event(type, { bubbles: true, cancelable: true }) as DragEvent
  Object.defineProperty(e, 'dataTransfer', {
    value: { types: ['Files'], items: [], dropEffect: 'none' },
  })
  return e
}

beforeEach(() => {
  mocks.enqueue.mockReset()
  mocks.filesFromDrop.mockReset().mockResolvedValue([{ file: new File(['x'], 'a.txt'), relPath: 'a.txt' }])
})

afterEach(() => {
  cleanup()
  document.querySelectorAll('.scrim').forEach((el) => el.remove())
})

describe('DropZone while a modal dialog is open', () => {
  it('ignores dragenter and drop when .scrim is present', async () => {
    const scrim = document.createElement('div')
    scrim.className = 'scrim'
    document.body.append(scrim)

    const { container } = render(() => <DropZone />)
    window.dispatchEvent(dragEvent('dragenter'))
    expect(container.querySelector('.drop-layer')).toBeNull()

    window.dispatchEvent(dragEvent('drop'))
    await Promise.resolve()
    await Promise.resolve()
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })

  it('still accepts drops when no dialog is open', async () => {
    const { container } = render(() => <DropZone />)
    window.dispatchEvent(dragEvent('dragenter'))
    expect(container.querySelector('.drop-layer')).not.toBeNull()

    window.dispatchEvent(dragEvent('drop'))
    await waitFor(() => expect(mocks.enqueue).toHaveBeenCalledTimes(1))
  })
})
