/**
 * Interface icons: 16-unit line drawings in currentColor. The root sets a 1.5
 * stroke with round caps and joins; icons ported from the approved mockup
 * (synology.html `g-*` symbols) keep their original stroke widths.
 */
export type IconName =
  | 'back' | 'forward' | 'up' | 'refresh' | 'search' | 'chevron-down' | 'chevron-up' | 'chevron-right' | 'upload' | 'plus' | 'download'
  | 'edit' | 'copy' | 'move' | 'delete' | 'share' | 'list' | 'grid' | 'moon' | 'sun' | 'close' | 'more' | 'retry' | 'stop'
  | 'broom' | 'gear' | 'link' | 'info' | 'folder-tree' | 'check' | 'warning' | 'play' | 'pause' | 'zoom-in' | 'zoom-out'
  | 'rotate' | 'subtitle' | 'external' | 'logout' | 'user' | 'lock' | 'menu' | 'folder' | 'transfer' | 'archive'
  | 'login' | 'github' | 'microsoft' | 'google' | 'dingtalk'
  | 'database' | 'users' | 'tag' | 'key' | 'eye' | 'eye-off' | 'code'

const ICONS: Record<IconName, string> = {
  code: '<path d="M5.5 4L1.8 8l3.7 4M10.5 4l3.7 4-3.7 4"/>',
  back: '<path d="M10 3.5L5.5 8l4.5 4.5" stroke-width="1.6"/>',
  forward: '<path d="M6 3.5L10.5 8 6 12.5" stroke-width="1.6"/>',
  up: '<path d="M8 13V3.5M4 7.5l4-4 4 4"/>',
  refresh: '<path d="M13 8a5 5 0 1 1-1.46-3.54M13 2.5v3h-3"/>',
  search: '<circle cx="7" cy="7" r="4.6"/><path d="M10.5 10.5L14 14"/>',
  'chevron-down': '<path d="M4 6l4 4 4-4"/>',
  'chevron-up': '<path d="M4 10l4-4 4 4"/>',
  'chevron-right': '<path d="M6 4l4 4-4 4"/>',
  upload: '<path d="M8 11.5V3M4.5 6.5L8 3l3.5 3.5M3 13.5h10"/>',
  plus: '<path d="M8 3v10M3 8h10" stroke-width="1.6"/>',
  download: '<path d="M8 2.5V11M4.5 7.5L8 11l3.5-3.5M3 13.5h10"/>',
  edit: '<path d="M3 13l.6-2.7 7.3-7.3 2.1 2.1-7.3 7.3zM9.6 4.3l2.1 2.1" stroke-width="1.4"/>',
  copy: '<path d="M5.5 5.5h7v7h-7zM3.5 10.5v-7h7" stroke-width="1.4"/>',
  move: '<path d="M2.5 8h9M8.5 4.5L12 8l-3.5 3.5M13.5 3v10" stroke-width="1.4"/>',
  delete: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" stroke-width="1.4"/>',
  share:
    '<g stroke-width="1.3"><circle cx="4" cy="8" r="1.8"/><circle cx="12" cy="4" r="1.8"/><circle cx="12" cy="12" r="1.8"/>' +
    '<path d="M5.6 7.1l4.8-2.3M5.6 8.9l4.8 2.3"/></g>',
  list: '<path d="M3 4.5h10M3 8h10M3 11.5h10"/>',
  grid: '<path d="M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3zM9 9h4v4H9z" stroke-width="1.3"/>',
  moon: '<path d="M13.2 9.6A5.6 5.6 0 1 1 6.4 2.8a4.4 4.4 0 0 0 6.8 6.8z" stroke-width="1.4"/>',
  sun:
    '<g stroke-width="1.4"><circle cx="8" cy="8" r="2.7"/>' +
    '<path d="M8 1.6v1.5M8 12.9v1.5M1.6 8h1.5M12.9 8h1.5M3.5 3.5l1 1M11.5 11.5l1 1M3.5 12.5l1-1M11.5 4.5l1-1"/></g>',
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="3.5" cy="8" r="1.2"/><circle cx="8" cy="8" r="1.2"/><circle cx="12.5" cy="8" r="1.2"/></g>',
  retry: '<path d="M3 8a5 5 0 1 0 1.46-3.54M3 2.5v3h3"/>',
  stop: '<circle cx="8" cy="8" r="5.5" stroke-width="1.4"/><path d="M6 6h4v4H6z" fill="currentColor" stroke="none"/>',
  broom: '<path d="M9.5 2.5l-3 6M4 9.5h6l1 4H3z" stroke-width="1.4"/>',
  gear:
    '<g stroke-width="1.3"><path d="M6.6 3.6L6.7 1.9A6.2 6.2 0 0 1 9.3 1.9L9.4 3.6A4.6 4.6 0 0 1 11.1 4.6L12.6 3.9A6.2 6.2 0 0 1 13.9 6.1' +
    'L12.5 7A4.6 4.6 0 0 1 12.5 9L13.9 9.9A6.2 6.2 0 0 1 12.6 12.1L11.1 11.4A4.6 4.6 0 0 1 9.4 12.4L9.3 14.1A6.2 6.2 0 0 1 6.7 14.1' +
    'L6.6 12.4A4.6 4.6 0 0 1 4.9 11.4L3.4 12.1A6.2 6.2 0 0 1 2.1 9.9L3.5 9A4.6 4.6 0 0 1 3.5 7L2.1 6.1A6.2 6.2 0 0 1 3.4 3.9' +
    'L4.9 4.6A4.6 4.6 0 0 1 6.6 3.6z"/><circle cx="8" cy="8" r="1.9"/></g>',
  link: '<path d="M6.3 9.7l3.4-3.4M8.6 4.4l1.2-1.2a2.55 2.55 0 0 1 3.6 3.6l-1.2 1.2M7.4 11.6l-1.2 1.2a2.55 2.55 0 0 1-3.6-3.6l1.2-1.2"/>',
  info: '<circle cx="8" cy="8" r="5.75"/><path d="M8 7.3v3.6"/><circle cx="8" cy="5" r=".85" fill="currentColor" stroke="none"/>',
  'folder-tree': '<path d="M2.5 3.5h11v9h-11zM6 3.5v9" stroke-width="1.3"/>',
  check: '<path d="M3.5 8.3l3 3 6-6.3"/>',
  warning: '<path d="M8 2.6l5.9 10.4H2.1z"/><path d="M8 6.3v3"/><circle cx="8" cy="11.1" r=".8" fill="currentColor" stroke="none"/>',
  play: '<path d="M5.1 3.5v9l7-4.5z" fill="currentColor"/>',
  pause: '<g fill="currentColor" stroke="none"><rect x="4.2" y="3" width="2.6" height="10" rx=".7"/><rect x="9.2" y="3" width="2.6" height="10" rx=".7"/></g>',
  'zoom-in': '<circle cx="7" cy="7" r="4.6"/><path d="M10.5 10.5L14 14M5 7h4M7 5v4"/>',
  'zoom-out': '<circle cx="7" cy="7" r="4.6"/><path d="M10.5 10.5L14 14M5 7h4"/>',
  rotate: '<path d="M2.5 7.5h6V13h-6z"/><path d="M5.5 4h3a3.5 3.5 0 0 1 3.5 3.5v3M10.3 8.8l1.7 1.7 1.7-1.7"/>',
  subtitle: '<rect x="1.75" y="3.25" width="12.5" height="9.5" rx="1.5"/><path d="M4.3 8.3h2.6M8.9 8.3h2.8M4.3 10.4h7.4"/>',
  external: '<path d="M9.5 2.5h4v4M13.5 2.5L8 8M11.5 9.5v4h-9v-9h4"/>',
  logout: '<path d="M6.5 2.5h-3a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3M10.5 5l3 3-3 3M13.5 8H6"/>',
  user: '<circle cx="8" cy="5.3" r="2.8"/><path d="M2.8 13.6c.5-2.6 2.6-4.3 5.2-4.3s4.7 1.7 5.2 4.3"/>',
  lock: '<rect x="3" y="7" width="10" height="7" rx="1.2"/><path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2M8 9.7v1.6"/>',
  menu: '<path d="M2.5 4h11M2.5 8h11M2.5 12h11"/>',
  folder: '<path d="M2 4.2c0-.5.4-.9.9-.9h3.3l1.4 1.6h5.5c.5 0 .9.4.9.9v6.5c0 .5-.4.9-.9.9H2.9c-.5 0-.9-.4-.9-.9z" stroke-width="1.4"/>',
  transfer: '<path d="M5 2.5v10M2.5 10l2.5 2.5L7.5 10M11 13.5v-10M8.5 6L11 3.5 13.5 6"/>',
  archive: '<rect x="2.5" y="3" width="11" height="10" rx="1.3" stroke-width="1.4"/><path d="M2.5 6.2h11M8 6.2v6.8M6.7 8.4h1.3M8 10.4h1.3" stroke-width="1.3"/>',
  // Single sign-on platforms (sso_login_platform), simplified line drawings of their marks.
  login: '<path d="M9.5 2.5h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-3M6 5l3 3-3 3M9 8H2.5"/>',
  github:
    '<path d="M6 13.6v-1.9c0-.6.2-1 .5-1.3-1.9-.2-3.7-1-3.7-4 0-.9.3-1.6.8-2.2-.1-.3-.3-1.1.1-2.2 0 0 .7-.2 2.2.8a7.6 7.6 0 0 1 4.2 0' +
    'c1.5-1 2.2-.8 2.2-.8.4 1.1.2 1.9.1 2.2.5.6.8 1.3.8 2.2 0 3-1.8 3.8-3.7 4 .3.3.5.8.5 1.5v1.7M6 12.2c-2.2.6-2.3-1.2-3.2-1.5" stroke-width="1.3"/>',
  microsoft: '<path d="M2.5 2.5h5v5h-5zM8.5 2.5h5v5h-5zM2.5 8.5h5v5h-5zM8.5 8.5h5v5h-5z" stroke-width="1.2"/>',
  google: '<path d="M12.2 4.5A5.5 5.5 0 1 0 13.5 8H8.5"/>',
  dingtalk: '<path d="M2.5 4.3c3.4 1 6.6 1 10.6-.9-.6 2.3-1.8 3.7-3.4 4.2h2.4L7 12.8l1-3.1C5.4 9.5 3.4 7.4 2.5 4.3z" stroke-width="1.3"/>',
  database: '<ellipse cx="8" cy="4" rx="5" ry="1.8"/><path d="M3 4v8c0 1 2.2 1.8 5 1.8s5-.8 5-1.8V4M3 8c0 1 2.2 1.8 5 1.8s5-.8 5-1.8"/>',
  users: '<circle cx="6" cy="5.5" r="2.3"/><path d="M2 13.2c.4-2.1 2-3.4 4-3.4s3.6 1.3 4 3.4"/><circle cx="11.2" cy="6.2" r="1.7"/><path d="M11.2 10.2c1.4 0 2.6.9 3 2.5"/>',
  tag: '<path d="M2.5 8.2V3.5a1 1 0 0 1 1-1h4.7l5.3 5.3a1 1 0 0 1 0 1.4l-4.3 4.3a1 1 0 0 1-1.4 0z"/><circle cx="5.6" cy="5.6" r=".8" fill="currentColor" stroke="none"/>',
  key: '<circle cx="5.5" cy="8" r="2.8"/><path d="M8.3 8H14M11.5 8v2.2M13.5 8v1.7"/>',
  eye: '<path d="M1.8 8s2.4-4 6.2-4 6.2 4 6.2 4-2.4 4-6.2 4-6.2-4-6.2-4z"/><circle cx="8" cy="8" r="1.8"/>',
  'eye-off': '<path d="M2.5 2.5l11 11M6.6 6.7A1.8 1.8 0 0 0 9.3 9.4M4.3 4.8C2.8 5.9 1.8 8 1.8 8s2.4 4 6.2 4c1.3 0 2.5-.4 3.5-1M13.5 9.8c.4-.9.7-1.8.7-1.8s-2.4-4-6.2-4c-.6 0-1.2.1-1.8.3"/>',
}

export const iconNames = Object.keys(ICONS) as IconName[]

export function Icon(props: { name: IconName; size?: number }) {
  return (
    <svg
      class="icon"
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      innerHTML={ICONS[props.name]}
    />
  )
}
