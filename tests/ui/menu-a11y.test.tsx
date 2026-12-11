import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const api = vi.hoisted(() => ({ fsList: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  can: () => true,
  me: () => ({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }),
  isGuest: () => false,
}))

import { Toolbar } from '~/pages/files/Toolbar'
import { setLocale } from '~/i18n'
import { UserMenu } from '~/shell/UserMenu'
import { dir } from '~/state/files'
import { setPref } from '~/state/prefs'
import { initRouter } from '~/state/router'
import { initViewport } from '~/state/viewport'
import { closeMenu, openMenu, openMenuFrom, type MenuItem } from '~/ui/Menu'
import { readSheet, statements } from '../styles/sheets'
import { useNarrow } from '../viewport'

const obj = (name: string, is_dir = false): Obj => ({ name, size: 5, is_dir, modified: '', created: '', sign: '', thumb: '', type: 0 })

afterEach(() => {
  cleanup()
  closeMenu()
  initViewport(undefined)
  document.body.innerHTML = ''
})

const menu = () => screen.queryByRole('menu')
/** A mouse press and the click that follows it, as a browser sends them. */
function mouseClick(el: Element) {
  fireEvent.pointerDown(el, { pointerType: 'mouse' })
  fireEvent.mouseDown(el)
  fireEvent.mouseUp(el)
  fireEvent.click(el, { detail: 1 })
}

function Opener(p: { items: () => MenuItem[] }) {
  return (
    <button type="button" aria-haspopup="menu" onClick={(e) => openMenuFrom(e, p.items())}>
      open
    </button>
  )
}
const items = (): MenuItem[] => [
  { id: 'a', label: 'A', onSelect: vi.fn() },
  { id: 'b', label: 'B', disabled: true, onSelect: vi.fn() },
  { id: 'c', label: 'C', onSelect: vi.fn() },
]

describe('a dropdown and its button (F53, F42)', () => {
  it('a second click on its own button closes it (mouse as well as touch); aria-expanded follows', () => {
    render(() => <Opener items={items} />)
    const btn = screen.getByRole('button', { name: 'open' })
    expect(btn.getAttribute('aria-expanded')).toBeNull()
    mouseClick(btn)
    expect(menu()).not.toBeNull()
    expect(btn.getAttribute('aria-expanded')).toBe('true')
    mouseClick(btn)
    expect(menu()).toBeNull()
    expect(btn.getAttribute('aria-expanded')).toBeNull()
    mouseClick(btn) // and the next click opens it again
    expect(menu()).not.toBeNull()
  })

  it('a press elsewhere still lets its click through (mouse)', () => {
    const other = vi.fn()
    render(() => (
      <>
        <Opener items={items} />
        <button type="button" onClick={other}>other</button>
      </>
    ))
    mouseClick(screen.getByRole('button', { name: 'open' }))
    mouseClick(screen.getByRole('button', { name: 'other' }))
    expect(menu()).toBeNull()
    expect(other).toHaveBeenCalledTimes(1)
  })
})

describe('the highlighted item (F39)', () => {
  it('opened from the keyboard, the first enabled item is highlighted and named by aria-activedescendant', () => {
    render(() => <Opener items={items} />)
    fireEvent.click(screen.getByRole('button', { name: 'open' }), { detail: 0 }) // Enter or Space on the button
    const m = menu()!
    expect(m.classList.contains('kbd')).toBe(true)
    const active = m.querySelector('.menu-item.active')!
    expect(active.textContent).toBe('A')
    expect(m.getAttribute('aria-activedescendant')).toBe(active.id)
    fireEvent.keyDown(m, { key: 'ArrowDown' }) // B is disabled
    expect(document.getElementById(m.getAttribute('aria-activedescendant')!)!.textContent).toBe('C')
  })

  it('opened with the mouse nothing is highlighted until a key or a mouse pointer picks an item; touch pointerenter does not highlight', () => {
    openMenu({ x: 0, y: 0 }, items())
    const m = menu()!
    expect(m.querySelector('.menu-item.active')).toBeNull()
    expect(m.hasAttribute('aria-activedescendant')).toBe(false)
    expect(screen.getByText('C').closest('.menu-item')!.tagName).toBe('BUTTON')
    fireEvent.pointerEnter(screen.getByText('C').closest('.menu-item')!, { pointerType: 'touch' })
    expect(m.querySelector('.menu-item.active')).toBeNull()
    fireEvent.keyDown(m, { key: 'ArrowDown' })
    expect(m.classList.contains('kbd')).toBe(true)
    fireEvent.pointerEnter(screen.getByText('C').closest('.menu-item')!, { pointerType: 'mouse' })
    expect(m.classList.contains('kbd')).toBe(false)
    expect(m.querySelector('.menu-item.active')!.textContent).toBe('C')
  })

  it('resize closes a menu only when innerWidth changes (ignores mobile address-bar height shifts)', () => {
    const origW = window.innerWidth
    try {
      Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
      openMenu({ x: 0, y: 0 }, items())
      fireEvent(window, new Event('resize'))
      expect(menu()).not.toBeNull()
      Object.defineProperty(window, 'innerWidth', { value: 844, configurable: true })
      fireEvent(window, new Event('resize'))
      expect(menu()).toBeNull()
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: origW, configurable: true })
    }
  })

  it('supports read-only multi-line info items and skips them in keyboard navigation', () => {
    const run = vi.fn()
    openMenu({ x: 0, y: 0 }, [
      { id: 'info', label: 'Long error message details', info: true, onSelect: run },
      { separator: true },
      { id: 'a', label: 'Retry', onSelect: run },
    ])
    const m = menu()!
    const infoEl = screen.getByText('Long error message details').closest('.menu-item')!
    expect(infoEl.classList.contains('menu-info')).toBe(true)
    expect(infoEl.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(infoEl)
    expect(run).not.toHaveBeenCalled()
    expect(menu()).not.toBeNull()
    fireEvent.keyDown(m, { key: 'ArrowDown' })
    expect(m.querySelector('.menu-item.active')!.textContent).toBe('Retry')
  })

  it('openMenuFrom opens a bottom sheet on narrow viewports', () => {
    useNarrow()
    render(() => <Opener items={items} />)
    const btn = screen.getByRole('button', { name: 'open' })
    fireEvent.click(btn)
    const m = menu()!
    expect(m.classList.contains('sheet')).toBe(true)
    expect(document.querySelector('.sheet-scrim')).not.toBeNull()
    expect(btn.getAttribute('aria-expanded')).toBe('true')
  })

  it('the keyboard highlight is a blue ring (≥ 3:1 in both themes); the mouse keeps the hover tint', () => {
    const rules = statements(readSheet('overlay.css'))
    const ring = rules.find(([sel]) => /\.menu\.kbd\s+\.menu-item\.active/.test(sel))
    expect(ring?.[1]).toMatch(/var\(--blue\)/)
    expect(rules.find(([sel]) => sel === '.menu-item.active')?.[1]).toMatch(/var\(--hover\)/)
  })

  it('the tree splitter shows a solid blue line when focused from the keyboard', () => {
    const rule = statements(readSheet('filepage.css')).find(([sel]) => sel === '.fp-split:focus-visible')
    expect(rule?.[1]).toMatch(/var\(--blue\)/)
  })
})

describe('checked options say so (F42)', () => {
  it('checkbox and radio items expose role and aria-checked, and still show the check', () => {
    openMenu({ x: 0, y: 0 }, [
      { id: 'o', label: 'Overwrite', checked: true, onSelect: vi.fn() },
      { id: 'l', label: 'List', checked: false, radio: true, onSelect: vi.fn() },
      { id: 'g', label: 'Grid', checked: true, radio: true, onSelect: vi.fn() },
      { id: 'x', label: 'Plain', onSelect: vi.fn() },
    ])
    expect(screen.getByRole('menuitemcheckbox', { name: 'Overwrite' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('menuitemradio', { name: 'List' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('menuitemradio', { name: 'Grid' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('menuitem', { name: 'Plain' }).hasAttribute('aria-checked')).toBe(false)
    expect(screen.getByRole('menuitemcheckbox', { name: 'Overwrite' }).querySelector('.menu-ico svg')).not.toBeNull()
    expect(screen.getByRole('menuitemradio', { name: 'List' }).querySelector('.menu-ico svg')).toBeNull()
  })
})

describe('the file page and the user menu (F42)', () => {
  beforeEach(async () => {
    history.replaceState(null, '', '/a')
    initRouter('/')
    api.fsList.mockResolvedValue({ code: 200, message: '', data: { content: [obj('f.txt')], total: 1, readme: '', header: '', write: true, provider: 'Local' } })
    await dir.open('/a', { refresh: true })
  })

  it('the toolbar menu buttons are menu buttons; 上传 says which options are on', () => {
    setPref('uploadOverwrite', true)
    setPref('uploadAsTask', false)
    render(() => <Toolbar open={() => {}} />)
    for (const name of ['上传', '新增', '更多', '视图选项']) {
      const b = screen.getByRole('button', { name })
      expect(b.getAttribute('aria-haspopup'), name).toBe('menu')
    }
    const upload = screen.getByRole('button', { name: '上传' })
    mouseClick(upload)
    expect(upload.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('menuitemcheckbox', { name: '覆盖同名文件' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('menuitemcheckbox', { name: '作为后台任务上传' }).getAttribute('aria-checked')).toBe('false')
    setPref('mixFolders', false)
    mouseClick(screen.getByRole('button', { name: '视图选项' }))
    expect(upload.hasAttribute('aria-expanded')).toBe(false)
    setPref('view', 'list')
    expect(screen.getByRole('menuitemradio', { name: '列表' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('menuitemradio', { name: '网格' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('menuitemcheckbox', { name: '文件夹和文件混合排序' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('menuitemcheckbox', { name: '显示创建日期' })).toBeTruthy()
    mouseClick(screen.getByRole('menuitemcheckbox', { name: '文件夹和文件混合排序' }))
    mouseClick(screen.getByRole('button', { name: '视图选项' }))
    expect(screen.getByRole('menuitemcheckbox', { name: '文件夹和文件混合排序' }).getAttribute('aria-checked')).toBe('true')
    setPref('mixFolders', false)
  })

  it('the user button is named with the user name it shows, and its language and theme are radios', async () => {
    await setLocale('zh-CN')
    render(() => <UserMenu />)
    const b = screen.getByRole('button', { name: /admin/ })
    expect(b.getAttribute('aria-haspopup')).toBe('menu')
    expect(b.getAttribute('aria-label')).toMatch(/^admin/) // label in name (WCAG 2.5.3)
    mouseClick(b)
    expect(b.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('menuitemradio', { name: '语言 · 中文' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getAllByRole('menuitemradio').filter((r) => r.getAttribute('aria-checked') === 'true')).toHaveLength(2)
  })
})
