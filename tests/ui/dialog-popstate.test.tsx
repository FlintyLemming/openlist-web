import { cleanup, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it } from 'vitest'
import { confirmDialog, promptDialog } from '~/ui/Dialog'

// F25: Back / Forward dismisses a dialog as its cancel, like the menus.
afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

const back = () => window.dispatchEvent(new PopStateEvent('popstate'))

describe('dialogs and history steps', () => {
  it('a confirm resolves as cancelled and goes away', async () => {
    const answer = confirmDialog({ title: '删除', message: 'x' })
    expect(await screen.findByRole('dialog', { name: '删除' })).toBeTruthy()
    back()
    expect(await answer).toBe(false)
    await Promise.resolve()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a prompt whose field took focus itself resolves as cancelled too', async () => {
    const answer = promptDialog({ title: '新建文件夹', initial: 'x' })
    const dlg = await screen.findByRole('dialog', { name: '新建文件夹' })
    expect(dlg.contains(document.activeElement)).toBe(true)
    back()
    expect(await answer).toBeNull()
  })

  it('stops listening once closed: a later Back reaches nothing of it', async () => {
    const answer = confirmDialog({ title: 'A', message: 'x' })
    await screen.findByRole('dialog', { name: 'A' })
    back()
    await answer
    const next = confirmDialog({ title: 'B', message: 'y' })
    await screen.findByRole('dialog', { name: 'B' })
    back()
    expect(await next).toBe(false)
  })
})
