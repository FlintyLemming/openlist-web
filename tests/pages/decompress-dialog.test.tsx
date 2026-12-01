import { cleanup, fireEvent, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it } from 'vitest'
import { decompressDialog } from '~/pages/files/dialogs/DecompressDialog'

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

describe('decompress dialog (spec §8.8)', () => {
  it('masks the archive password, and still hands it over', async () => {
    const answer = decompressDialog({ name: 'x.zip', dir: '/a' })
    const field = (await screen.findByLabelText('压缩包密码')) as HTMLInputElement
    expect(field.type).toBe('password')
    expect(field.autocomplete).toBe('off') // not the sign-in password the browser may have saved
    fireEvent.input(field, { target: { value: 's3cret' } })
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    expect(await answer).toEqual({ dst: '/a', pass: 's3cret', newDir: false, overwrite: false })
  })
})
