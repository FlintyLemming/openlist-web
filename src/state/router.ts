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

const prefixOf = (basePath: string) => (basePath === '/' ? '' : basePath.replace(/\/+$/, ''))

export function parseLocation(basePath: string, pathname: string, search: string): Loc {
  const prefix = prefixOf(basePath)
  let p = pathname
  if (prefix && (p === prefix || p.startsWith(prefix + '/'))) p = p.slice(prefix.length)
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
  const prefix = prefixOf(basePath)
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

export function navigate(path: string, o: { replace?: boolean; query?: Record<string, string | undefined> } = {}): void {
  const href = hrefFor(base, path, o.query)
  if (o.replace) history.replaceState(null, '', href)
  else history.pushState(null, '', href)
  sync()
}

export function back(): void {
  history.back()
}
