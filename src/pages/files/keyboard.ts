import type { SelAction } from '~/lib/selection'
import { readmeSelection } from './view'

export type FileCommand = 'open' | 'up' | 'delete' | 'rename' | 'copy' | 'cut' | 'paste' | 'selectAll'
export type FileKey = { action: SelAction } | { command: FileCommand } | { type: string } | null

/** Layout facts the keymap needs: items per grid row (omit for the table) and items per PageUp/PageDown. */
export interface KeyView {
  cols?: number
  page?: number
}

export const isTextField = (t: EventTarget | null, allowCheck = false): boolean =>
  t instanceof Element &&
  !(allowCheck && (t as HTMLInputElement).type === 'checkbox') &&
  !!t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')

/** The letter for Ctrl/⌘ shortcuts, falling back to the physical key on non-Latin layouts. */
const letter = (e: KeyboardEvent) =>
  /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : ''

const SHORTCUTS: Record<string, FileCommand> = { a: 'selectAll', c: 'copy', x: 'cut', v: 'paste' }

/** Explorer keyboard rules for the file list (spec §8.4). Returns null for keys the list leaves alone. */
export function fileKeymap(e: KeyboardEvent, view: KeyView = {}): FileKey {
  if (e.isComposing || isTextField(e.target)) return null
  const mod = e.ctrlKey || e.metaKey
  const move = (delta: number): FileKey => ({
    action: { t: 'move', delta, ...(e.shiftKey ? { extend: true } : mod ? { keep: true } : {}) },
  })
  const row = view.cols ?? 1
  const page = view.page ?? 10
  switch (e.key) {
    case 'ArrowDown':
      return e.altKey ? null : move(row)
    case 'ArrowUp':
      return e.altKey ? { command: 'up' } : move(-row)
    case 'ArrowRight':
    case 'ArrowLeft':
      // The table has no horizontal cursor; Alt+← / → stay browser history keys.
      return view.cols && !e.altKey ? move(e.key === 'ArrowRight' ? 1 : -1) : null
    case 'PageDown':
      return move(page)
    case 'PageUp':
      return move(-page)
    case 'Home':
    case 'End': {
      const t = e.key === 'Home' ? 'home' : 'end'
      if (e.shiftKey) return { action: { t, extend: true } }
      return mod ? move(t === 'home' ? -Infinity : Infinity) : { action: { t } }
    }
    case ' ':
      return { action: { t: 'space' } }
    case 'Escape':
      return { action: { t: 'clear' } }
    case 'Enter':
      return { command: 'open' }
    case 'Backspace':
      return { command: e.metaKey ? 'delete' : 'up' } // ⌘⌫ deletes, as in Finder
    case 'Delete':
      return { command: 'delete' }
    case 'F2':
      return { command: 'rename' }
  }
  if (mod) {
    const command = e.altKey ? undefined : SHORTCUTS[letter(e)]
    return command ? { command } : null
  }
  return !e.altKey && [...e.key].length === 1 ? { type: e.key } : null
}

const MODAL_OVERLAY = '.vw, .dlg, .drawer, [role="menu"], [role="dialog"]'
const TEXT_AREA = '.rm-box, .ann'

/**
 * True when a window-level Ctrl/⌘+A should select all files on the page rather than letting the browser handle it.
 * Yields to text fields, IME composition, modals/viewer/menus, and text selections or clicks inside readme/announcement.
 */
export function shouldHandlePageSelectAll(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.isComposing || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || letter(e) !== 'a') return false
  if (isTextField(e.target, true) || isTextField(document.activeElement, true)) return false
  if ((e.target instanceof Element && e.target.closest(TEXT_AREA)) || readmeSelection(TEXT_AREA)) return false
  return !document.querySelector(MODAL_OVERLAY)
}
