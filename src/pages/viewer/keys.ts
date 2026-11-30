/** What a key pressed in the viewer asks for (spec §9.1). `leave` moves out of the focused field instead of closing. */
export type ViewerKey = 'close' | 'prev' | 'next' | 'leave'

/** Inputs whose keys mean nothing to them: the viewer may use ←, → and Esc while they have focus. */
const KEYLESS = new Set(['checkbox', 'button', 'submit', 'reset', 'file', 'color', 'image'])

/** True when keys belong to the focused element: text and number inputs, the editor, selects, editable content. */
export function inField(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) return !KEYLESS.has(target.type)
  return target instanceof Element && !!target.closest('textarea, select, [contenteditable]:not([contenteditable="false"])')
}

/** Esc closes, or first leaves the field being typed in; ← → step to the previous / next file, never while typing. */
export function viewerKey(e: KeyboardEvent, typing: boolean): ViewerKey | null {
  if (e.isComposing) return null
  if (e.key === 'Escape') return typing ? 'leave' : 'close'
  if (typing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null
  return e.key === 'ArrowLeft' ? 'prev' : e.key === 'ArrowRight' ? 'next' : null
}
