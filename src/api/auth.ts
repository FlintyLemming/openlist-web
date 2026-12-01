import { get, post, type Resp } from './http'
import type { User } from './types'

export type PublicSettings = Record<string, string>
export interface LoginBody {
  username: string
  password: string
  otp_code: string
}

export const fetchPublicSettings = () => get<PublicSettings>('/public/settings', { skipAuthRedirect: true })
export const fetchInitStatus = () => get<{ initialized: boolean }>('/public/init_status', { skipAuthRedirect: true })
export const initSetup = (b: { username: string; password: string; site_title: string }) =>
  post<null>('/public/init/setup', b, { skipAuthRedirect: true })
export const fetchMe = () => get<User>('/me', { skipAuthRedirect: true })
/** Who `token` belongs to, without signing in with it. */
export const fetchMeAs = (token: string) => get<User>('/me', { headers: { Authorization: token }, skipAuthRedirect: true })
export const loginHash = (b: LoginBody): Promise<Resp<{ token: string }>> =>
  post('/auth/login/hash', b, { skipAuthRedirect: true })
export const loginLdap = (b: LoginBody): Promise<Resp<{ token: string }>> =>
  post('/auth/login/ldap', b, { skipAuthRedirect: true })
export const logoutApi = () => get<null>('/auth/logout', { skipAuthRedirect: true })
export interface WebauthnBegin {
  session: string
  options: { publicKey: PublicKeyCredentialRequestOptionsJSON }
}
export const webauthnBeginLogin = (username: string) =>
  get<WebauthnBegin>('/authn/webauthn_begin_login', { query: { username }, skipAuthRedirect: true })
export const webauthnFinishLogin = (username: string, session: string, credentialJSON: string) =>
  post<{ token: string }>('/authn/webauthn_finish_login', credentialJSON, {
    query: { username },
    headers: { session, 'Content-Type': 'application/json' },
    skipAuthRedirect: true,
  })
