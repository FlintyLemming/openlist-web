import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const dir = resolve('src/styles')
const imported = [...readFileSync(resolve('src/main.tsx'), 'utf8').matchAll(/^import '\.\/styles\/([\w-]+\.css)'/gm)].map(([, f]) => f!)
const sheets = readdirSync(dir).filter((f) => f.endsWith('.css'))

describe('style sheets (split by responsibility, global constraint: files ≲ 300 lines)', () => {
  it('main.tsx imports every sheet once, in the cascade order the split kept', () => {
    expect([...imported].sort()).toEqual([...sheets].sort())
    expect(imported).toEqual([
      'tokens.css', 'base.css',
      'components.css', 'feedback.css', // was components.css
      'overlay.css',
      'shell.css', 'auth.css', 'filepage.css', // was shell.css
      'files.css', 'search.css', 'readme.css', // was files.css
      'ops.css', 'upload.css', 'viewer.css', 'viewer-office.css', 'viewer-media.css', 'viewer-archive.css', 'transfer.css', 'transfer-forms.css', 'share.css', 'manage.css', 'manage-forms.css', 'touch.css',
      'mobile.css', // last: its narrow-screen rules override the ones above
    ])
  })

  it('no sheet is over 300 lines', () => {
    const long = sheets.map((f) => [f, readFileSync(resolve(dir, f), 'utf8').split('\n').length - 1] as const).filter(([, n]) => n > 300)
    expect(long).toEqual([])
  })
})
