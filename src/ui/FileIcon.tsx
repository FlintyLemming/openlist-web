import type { FileKind } from '~/lib/filetype'

export type FileIconKind = FileKind | 'nas' | 'cloud'

// Paths copied from the approved mockup's `f-*` symbols (synology.html); audio and other follow the same page shape.
const PAGE = 'M3.2 1.5h6.3l3.3 3.3v9c0 .4-.3.7-.7.7H3.2a.7.7 0 0 1-.7-.7V2.2c0-.4.3-.7.7-.7z'
const page = (body: string, fold: string, glyph = '') =>
  `<path d="${PAGE}" fill="${body}"/><path d="M9.5 1.5v3.3h3.3z" fill="${fold}"/>${glyph}`
const LINES = '<path d="M4.8 7.5h6.4M4.8 9.5h6.4M4.8 11.5h4" stroke="#fff" stroke-width="1"/>'

const FILE_ICONS: Record<FileIconKind, string> = {
  folder:
    '<path d="M1.5 3.6c0-.5.4-.9.9-.9h3.7l1.4 1.5h6.1c.5 0 .9.4.9.9v1.1H1.5z" fill="#e9a823"/>' +
    '<path d="M1.5 5.6h13v6.8c0 .5-.4.9-.9.9H2.4a.9.9 0 0 1-.9-.9z" fill="#ffc64a"/>',
  video: page('#8a63e6', '#c4b0f5', '<path d="M6.4 7.4v4l3.3-2z" fill="#fff"/>'),
  audio: page(
    '#f2784b',
    '#f9c1ac',
    '<path d="M6.05 7.15l4.7-1v4.75h-.9V7.84l-2.9.62v3.24h-.9z" fill="#fff"/>' +
      '<circle cx="5.8" cy="11.7" r="1.15" fill="#fff"/><circle cx="9.6" cy="10.9" r="1.15" fill="#fff"/>',
  ),
  image: page(
    '#27ae6b',
    '#9adbb9',
    '<path d="M4.5 12.2l2.2-3 1.6 1.9 1.1-1.3 2 2.4z" fill="#fff"/><circle cx="6" cy="7.3" r=".9" fill="#fff"/>',
  ),
  archive: page(
    '#c98a2e',
    '#ecc78f',
    '<path d="M6.6 3.2h1.2v1H6.6zM7.8 4.2H9v1H7.8zM6.6 5.2h1.2v1H6.6zM7.8 6.2H9v1H7.8zM6.6 8h2.4v2.6H6.6z" fill="#fff"/>',
  ),
  pdf: page(
    '#e2453c',
    '#f4aaa5',
    '<path d="M4.6 11.6c1.8-.9 3.6-3.6 3.4-5-.2-1-1.3-.7-1.1.3.3 1.6 2.4 3.9 4.6 4.3" fill="none" stroke="#fff" stroke-width=".9"/>',
  ),
  doc: page('#3a86e8', '#a9cbf6', LINES),
  text: page('#7d8b99', '#c5cdd5', LINES),
  other: page('#7d8b99', '#c5cdd5'),
  nas:
    '<rect x="2" y="2.5" width="12" height="11" rx="1.6" fill="#55687c"/>' +
    '<rect x="3.6" y="4.3" width="8.8" height="2.2" rx=".6" fill="#8fa3b7"/>' +
    '<rect x="3.6" y="7.4" width="8.8" height="2.2" rx=".6" fill="#8fa3b7"/><circle cx="11.6" cy="11.6" r=".8" fill="#5ee38a"/>',
  cloud: '<path d="M4.6 12.6h7a3 3 0 0 0 .5-5.97 4.1 4.1 0 0 0-7.9 1.1A2.45 2.45 0 0 0 4.6 12.6z" fill="#3a9bf0"/>',
}

export const fileIconKinds = Object.keys(FILE_ICONS) as FileIconKind[]

/** Flat colour file-type icon: 16px in tables and trees, 48px in the grid view. */
export function FileIcon(props: { kind: FileIconKind; size?: 16 | 48 }) {
  return (
    <svg
      class="ficon"
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox="0 0 16 16"
      aria-hidden="true"
      innerHTML={FILE_ICONS[props.kind]}
    />
  )
}
