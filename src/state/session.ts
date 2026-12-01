import { batch, createSignal } from 'solid-js'
import { appConfig } from '~/config'
import { configureHttp } from '~/api/http'
import { fetchInitStatus, fetchMe, fetchPublicSettings, logoutApi } from '~/api/auth'
import type { User } from '~/api/types'
import { warnNotKept } from './kept'
import { navigate, loc, route } from './router'

export enum Perm {
  SeeHides = 0,
  AccessWithoutPassword,
  OfflineDownload,
  Write,
  Rename,
  Move,
  Copy,
  Remove,
  WebdavRead,
  WebdavManage,
  FtpRead,
  FtpManage,
  ReadArchives,
  Decompress,
  Share,
  CustomShareId,
}

const ROLE_GUEST = 1
const ROLE_ADMIN = 2
const TOKEN_KEY = 'token'

export function hasPerm(u: Pick<User, 'role' | 'permission'>, p: Perm): boolean {
  return u.role === ROLE_ADMIN || ((u.permission >> p) & 1) === 1
}

const [settings, setSettings] = createSignal<Record<string, string>>({})
const [me, setMe] = createSignal<User | null>(null)
export { settings, me }

export const setting = (key: string): string => settings()[key] ?? ''
export const settingBool = (key: string): boolean => {
  const v = setting(key)
  return v === 'true' || v === '1'
}
export const settingNum = (key: string, fallback: number): number => {
  const n = Number(setting(key))
  return setting(key) !== '' && Number.isFinite(n) ? n : fallback
}

const [tokenSig, setTokenSig] = createSignal(readToken())
function readToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? ''
  } catch {
    return ''
  }
}
export const token = (): string => tokenSig()
export function setToken(t: string): void {
  setTokenSig(t)
  try {
    localStorage.setItem(TOKEN_KEY, t)
  } catch {
    warnNotKept() // storage unavailable: kept in memory only, until a reload
  }
}
export function clearToken(): void {
  setTokenSig('')
  try {
    localStorage.removeItem(TOKEN_KEY)
  } catch {
    // ignore
  }
}

export const isAdmin = (): boolean => me()?.role === ROLE_ADMIN
export const isGuest = (): boolean => me()?.role === ROLE_GUEST
export const can = (p: Perm): boolean => {
  const u = me()
  return !!u && hasPerm(u, p)
}

const resetters: (() => void)[] = []

/** Registers client state that belongs to the signed-in account: it is dropped whenever the account changes. */
export function onAccountReset(fn: () => void): void {
  resetters.push(fn)
}

/**
 * Drops what the account signed in so far left behind (folder passwords, cached listings, the folder tree, clipboard,
 * selection, search, uploads), so the next account starts clean. In one batch: whatever is still on screen re-fetches
 * only after everything is gone.
 */
export function resetAccount(): void {
  batch(() => {
    for (const fn of resetters) fn()
  })
}

/** Who the client state belongs to; '' while nobody is signed in (a guest counts as an account). */
export const account = (): string => {
  const u = me()
  if (!u || (u.role !== ROLE_GUEST && !token())) return ''
  return `${u.id}\n${u.username}\n${u.base_path}`
}

/** The token was refused: go to the login page (except from the open pages), then drop the account's state. */
function signedOut(): void {
  clearToken()
  setMe(null)
  const name = route().name
  if (name !== 'login' && name !== 'init' && name !== 'share') {
    const l = loc()
    const search = l.query.toString()
    navigate('/@login', { query: { redirect: l.path + (search ? '?' + search : '') } })
  }
  resetAccount() // after leaving the page, so nothing on it re-fetches for nobody
}

function onUnauthorized(): void {
  signedOut()
}

configureHttp({ apiBase: appConfig.apiBase, getToken: token, onUnauthorized })

export async function boot(): Promise<{ initialized: boolean; meStatus: 'ok' | 'unauthorized' | 'error'; error?: string }> {
  const [s, init, first] = await Promise.all([fetchPublicSettings(), fetchInitStatus(), fetchMe()])
  let m = first
  if (m.code === 401 && token()) {
    // A refused token (expired, or every token after a backend restart) is cleared (spec §3.4), with what its account
    // left in this tab; asking again without it gets the guest where guests may browse (spec §7.3).
    clearToken()
    resetAccount()
    m = await fetchMe()
  }
  let error: string | undefined
  if (s.code === 200 && s.data) setSettings(s.data)
  // 503 means storages are still loading (spec 7.3): proceed with empty settings, not an error.
  else if (s.code !== 503) error = s.message || 'failed to load settings'
  // Deliberate: a failed init_status falls back to "initialized" so users are not trapped on the init page.
  const initialized = init.code === 200 ? init.data.initialized !== false : true
  let meStatus: 'ok' | 'unauthorized' | 'error' = 'error'
  if (m.code === 200 && m.data) {
    setMe(m.data)
    meStatus = 'ok'
  } else if (m.code === 401) {
    setMe(null)
    meStatus = 'unauthorized'
  } else error ??= m.message
  if (s.code !== 200 && s.code !== 503) meStatus = 'error'
  return error === undefined ? { initialized, meStatus } : { initialized, meStatus, error }
}

export async function logout(): Promise<void> {
  await logoutApi()
  clearToken()
  setMe(null)
}
