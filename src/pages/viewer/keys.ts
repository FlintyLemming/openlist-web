/** What a key pressed in the viewer asks for (spec §9.1). `leave` moves out of the focused field instead of closing. */
export type ViewerKey = 'close' | 'prev' | 'next' | 'leave'

/** Inputs whose keys mean nothing to them: the viewer may use ←, → and Esc while they have focus. */
const KEYLESS = new Set(['checkbox', 'button', 'submit', 'reset', 'file', 'color', 'image'])

/** True when keys belong to the focused element: text and number inputs, the editor, selects, editable content. */
export function inField(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) return !KEYLESS.has(target.type)
  return target instanceof Element && !!target.closest('textarea, select, [contenteditable]:not([contenteditable="false"])')
}

/**
 * A focused `<video>` or `<audio>` (its native controls included, which report the element as the target). It keeps
 * ← and → for seeking, but unlike a text field it does not keep Esc.
 */
export const inMedia = (target: EventTarget | null): boolean => target instanceof HTMLMediaElement

/**
 * Esc closes, or first leaves the field being typed in; ← → step to the previous / next file, never while typing.
 * While a media element has focus (`media`) ← and → are its own, and PageUp / PageDown step through the files instead.
 */
export function viewerKey(e: KeyboardEvent, typing: boolean, media = false): ViewerKey | null {
  if (e.isComposing) return null
  if (e.key === 'Escape') return typing ? 'leave' : 'close'
  if (typing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null
  if (media) return e.key === 'PageUp' ? 'prev' : e.key === 'PageDown' ? 'next' : null
  return e.key === 'ArrowLeft' ? 'prev' : e.key === 'ArrowRight' ? 'next' : null
}
