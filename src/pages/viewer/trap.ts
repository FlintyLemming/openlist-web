const FOCUSABLE = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea, iframe, video[controls], audio[controls], [tabindex]:not([tabindex="-1"])'

/** What Tab can reach in the viewer: shown controls, not the sentinel that brings focus round. */
export const viewerStops = (root: HTMLElement): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.classList.contains('vw-sentinel') && el.getClientRects().length > 0)

/** Keeps Tab inside the viewer, as a dialog does: the list underneath is out of reach. */
export function trapTab(e: KeyboardEvent, root: HTMLElement): void {
  const items = viewerStops(root)
  const first = items[0]
  const last = items[items.length - 1]
  if (!first || !last) return e.preventDefault()
  if (e.shiftKey && (document.activeElement === first || document.activeElement === root)) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    // A player or a frame takes Tab through its own controls while it stays the active element: leave it to the
    // browser, and the sentinel at the end of the dialog brings the focus back to the first control.
    if (last instanceof HTMLMediaElement || last instanceof HTMLIFrameElement) return
    e.preventDefault()
    first.focus()
  }
}
