import { createSignal } from 'solid-js'
import { decodePath, encodePath, normalizePath } from '~/lib/path'

export interface Loc {
  path: string
  query: URLSearchParams
}
export type RouteName = 'login' | 'init' | 'files' | 'share' | 'transfer' | 'manage' | 'dev'
export interface Route {
  name: RouteName
  params: Record<string, string>
}

/** The base path as configured (the backend hands it over decoded: '/网盘', '/my files'), no trailing slash; '' at the root. */
const prefixOf = (basePath: string) => (basePath === '/' ? '' : basePath.replace(/\/+$/, ''))

/** The address's path below the base path. `pathname` is percent-encoded, so the base's segments are compared decoded. */
export function parseLocation(basePath: string, pathname: string, search: string): Loc {
  const base = prefixOf(basePath).split('/').filter(Boolean)
  const segs = pathname.split('/')
  const under = base.length > 0 && base.every((b, i) => decodePath(segs[i + 1] ?? '') === b)
  const p = under ? '/' + segs.slice(base.length + 1).join('/') : pathname
  return { path: normalizePath(decodePath(p)), query: new URLSearchParams(search) }
}

export function matchRoute(path: string): Route {
  const sub = (name: RouteName, head: string): Route | null => {
    if (path !== head && !path.startsWith(head + '/')) return null
    return { name, params: { sub: path.slice(head.length + 1) } }
  }
  if (path === '/@login') return { name: 'login', params: {} }
  if (path === '/@init') return { name: 'init', params: {} }
  if (path === '/@dev' || path.startsWith('/@dev/')) return { name: 'dev', params: {} }
  const tr = sub('transfer', '/@transfer')
  if (tr) return tr
  const mg = sub('manage', '/@manage')
  if (mg) return mg
  if (path.startsWith('/@s/')) {
    const rest = path.slice(4)
    const i = rest.indexOf('/')
    const sid = i < 0 ? rest : rest.slice(0, i)
    return { name: 'share', params: { sid, path: i < 0 ? '/' : rest.slice(i) } }
  }
  return { name: 'files', params: { path } }
}

export function hrefFor(basePath: string, path: string, query?: Record<string, string | undefined>): string {
  const prefix = encodePath(prefixOf(basePath))
  const p = normalizePath(path)
  let href = prefix + (p === '/' ? (prefix ? '' : '/') : encodePath(p).replace(/%40/g, '@'))
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined) qs.set(k, v)
  const s = qs.toString()
  if (s) href += '?' + s
  return href || '/'
}

let base = '/'
const [loc, setLoc] = createSignal<Loc>({ path: '/', query: new URLSearchParams() }, { equals: false })
const [route, setRoute] = createSignal<Route>({ name: 'files', params: { path: '/' } })
export { loc, route }

function sync(): void {
  const l = parseLocation(base, location.pathname, location.search)
  setLoc(l)
  setRoute(matchRoute(l.path))
}

let listening = false
export function initRouter(basePath: string): void {
  base = basePath
  if (!listening) {
    window.addEventListener('popstate', sync)
    listening = true
  }
  sync()
}

/**
 * Goes to `path` as a new history entry (`replace`: in place of the current one). The address already shown (the
 * current folder's crumb or tree node, clicked again) adds nothing: a duplicate entry would make Back seem stuck.
 */
export function navigate(path: string, o: { replace?: boolean; query?: Record<string, string | undefined> } = {}): void {
  const href = hrefFor(base, path, o.query)
  if (!o.replace && href === hrefFor(base, loc().path, Object.fromEntries(loc().query))) return
  if (o.replace) history.replaceState(null, '', href)
  else history.pushState(null, '', href)
  sync()
}

/**
 * The address as a `?redirect=` value: the path below the base, encoded (a '?' in a name stays part of the name), then
 * the query. `goRedirect` reads it back.
 */
export function refOf(l: Loc): string {
  const s = l.query.toString()
  return hrefFor('/', l.path) + (s ? '?' + s : '')
}

export function back(): void {
  history.back()
}

export type LeaveGuard = () => Promise<boolean> | boolean
let leaveGuard: LeaveGuard | null = null
let confirmingLeave = false

export function setLeaveGuard(fn: LeaveGuard | null): void {
  leaveGuard = fn
}

export async function confirmLeave(): Promise<boolean> {
  if (!leaveGuard) return true
  if (confirmingLeave) return false
  confirmingLeave = true
  try {
    return !!(await leaveGuard())
  } finally {
    confirmingLeave = false
  }
}

export async function navigateGuarded(path: string): Promise<void> {
  if (hrefFor(base, path) === hrefFor(base, loc().path, Object.fromEntries(loc().query))) return
  if (leaveGuard && !(await confirmLeave())) return
  navigate(path)
}
