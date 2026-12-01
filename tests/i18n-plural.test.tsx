import { cleanup, render } from '@solidjs/testing-library'
import { afterEach, describe, expect, it } from 'vitest'
import type { Obj } from '~/api/types'
import { setLocale, t, type DictKey } from '~/i18n'
import { en } from '~/i18n/en'
import { zh } from '~/i18n/zh-CN'
import { StatusBar } from '~/pages/files/StatusBar'

// F44 / F07: English counts of 1 are singular ("1 item", "Delete this item?"); Chinese has one form and is unchanged.
const f = (name: string): Obj => ({ name, size: 1024, is_dir: false, modified: '', created: '', sign: '', thumb: '', type: 0 })
const d = (name: string): Obj => ({ ...f(name), is_dir: true })

afterEach(async () => {
  cleanup()
  await setLocale('zh-CN')
})

describe('English plurals', () => {
  it('counted messages take the singular for 1 and the plural otherwise', async () => {
    await setLocale('en')
    expect(t('status.total', { n: 1 })).toBe('1 item')
    expect(t('status.total', { n: 0 })).toBe('0 items')
    expect(t('status.total', { n: 2 })).toBe('2 items')
    expect(t('ops.delete_msg', { n: 1 })).toBe('Delete this item? This cannot be undone.')
    expect(t('ops.delete_msg', { n: 3 })).toBe('Delete these 3 items? This cannot be undone.')
    expect(t('ops.clip_copy', { n: 1 })).toBe('Copied 1 item')
    expect(t('ops.clip_cut', { n: 2 })).toBe('Cut 2 items')
    expect(t('ops.paste_copy', { n: 1 })).toBe('Copy 1 item here')
    expect(t('ops.paste_cut', { n: 1 })).toBe('Move 1 item here')
    expect(t('ops.rename_n', { n: 1 })).toBe('Rename 1 item')
    expect(t('status.selected_only_dirs', { n: 1, k: 1 })).toBe('1 selected (including 1 folder)')
    expect(t('status.selected_dirs', { n: 3, size: '2 KB', k: 1 })).toBe('3 selected (2 KB, including 1 folder)')
    expect(t('status.selected_dirs', { n: 3, size: '1 KB', k: 2 })).toBe('3 selected (1 KB, including 2 folders)')
    expect(t('task.group_files', { n: 1 })).toBe('· 1 file')
    expect(t('task.skipped', { n: 1 })).toBe('1 task skipped (not applicable)')
    expect(t('task.delete_msg', { n: 1 })).toBe('Delete 1 task record? Downloaded files are not affected.')
    expect(t('offline.added', { n: 1 })).toBe('Added 1 download')
    expect(t('offline.recognized', { n: 1, kinds: 'HTTP 1' })).toBe('1 link: HTTP 1')
    expect(t('pkg.summary', { n: 1, size: '1 KB' })).toBe('1 file, 1 KB')
    expect(t('pkg.one_by_one', { n: 1 })).toBe('Download one by one (1 file)')
    expect(t('pkg.empty_dirs', { k: 1 })).toBe(' (including 1 empty folder)')
    expect(t('share.more_files', { n: 1 })).toBe('… 1 item in all')
  })

  it('the status bar (which bolds the numbers itself) is singular too', async () => {
    await setLocale('en')
    const { container } = render(() => <StatusBar count={1} selected={[d('x')]} />)
    expect(container.querySelector('.stat')!.textContent).toBe('1 item1 selected (including 1 folder)')
    expect([...container.querySelectorAll('b')].map((b) => b.textContent)).toEqual(['1', '1'])
  })

  it('Chinese is unchanged', async () => {
    await setLocale('zh-CN')
    expect(t('status.total', { n: 1 })).toBe('共 1 个项目')
    expect(t('ops.delete_msg', { n: 1 })).toBe(zh['ops.delete_msg'].replace('{n}', '1'))
  })

  it('every plural form in either dictionary is resolved: no {x|…|…} reaches the screen', async () => {
    const params = { n: 1, k: 1, done: 1, total: 1, size: '1 KB', name: 'a', msg: 'm', p: 1, free: '1 KB', cur: 'a', next: 'b', enc: 'GBK', dir: '/', kinds: 'HTTP 1' }
    for (const l of ['en', 'zh-CN'] as const) {
      await setLocale(l)
      for (const k of Object.keys(l === 'en' ? en : zh) as DictKey[]) {
        for (const n of [0, 1, 2]) expect(t(k, { ...params, n, k: n }), `${l} ${k}`).not.toMatch(/\{\w+\|/)
      }
    }
  })
})
