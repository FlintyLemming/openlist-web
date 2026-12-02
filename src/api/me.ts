import { request, type Resp } from './http'

export interface WebauthnCred {
  id: string
  fingerprint: string
}

export interface WebauthnRegBegin {
  options: { publicKey: PublicKeyCredentialCreationOptionsJSON }
  session: string
}

export interface SshPublicKey {
  id: number
  title: string
  fingerprint: string
  added_time: string
  last_used_time: string
}

export const meUpdate = (b: { username: string; password: string; sso_id: string }): Promise<Resp<null>> =>
  request<null>('POST', '/me/update', { body: b })

export const twoFaGenerate = (): Promise<Resp<{ qr: string; secret: string } | null>> =>
  request<{ qr: string; secret: string } | null>('POST', '/auth/2fa/generate')

export const twoFaVerify = (code: string, secret: string): Promise<Resp<null>> =>
  request<null>('POST', '/auth/2fa/verify', { body: { code, secret } })

export const adminCancel2fa = (id: number): Promise<Resp<null>> =>
  request<null>('POST', '/admin/user/cancel_2fa', { query: { id } })

export const authnCredentials = (): Promise<Resp<WebauthnCred[] | null>> =>
  request<WebauthnCred[] | null>('GET', '/authn/getcredentials')

export const authnBeginRegister = (): Promise<Resp<WebauthnRegBegin | null>> =>
  request<WebauthnRegBegin | null>('GET', '/authn/webauthn_begin_registration')

export const authnFinishRegister = (session: string, credentialJSON: string): Promise<Resp<string | null>> =>
  request<string | null>('POST', '/authn/webauthn_finish_registration', {
    body: credentialJSON,
    headers: { Session: session, 'Content-Type': 'application/json' },
  })

export const authnDelete = (id: string): Promise<Resp<string | null>> =>
  request<string | null>('POST', '/authn/delete_authn', { body: { id } })

export const sshKeyList = (): Promise<Resp<{ content: SshPublicKey[]; total: number } | null>> =>
  request<{ content: SshPublicKey[]; total: number } | null>('GET', '/me/sshkey/list')

export const sshKeyAdd = (title: string, key: string): Promise<Resp<null>> =>
  request<null>('POST', '/me/sshkey/add', { body: { title, key } })

export const sshKeyDelete = (id: number): Promise<Resp<null>> =>
  request<null>('POST', '/me/sshkey/delete', { query: { id } })
