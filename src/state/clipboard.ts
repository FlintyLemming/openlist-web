import { createSignal } from 'solid-js'
import { onAccountReset } from './session'

export interface Clip {
  mode: 'copy' | 'cut'
  /** Folder the names were taken from. */
  dir: string
  names: string[]
}

/** The file clipboard (Ctrl/⌘ + C / X); lives for the page session, not in storage. */
const [clip, setSignal] = createSignal<Clip | null>(null)
export { clip }

export function setClip(v: Clip | null): void {
  setSignal(v)
}
export function clearClip(): void {
  setSignal(null)
}

onAccountReset(clearClip) // another account's paths mean nothing to the next one
