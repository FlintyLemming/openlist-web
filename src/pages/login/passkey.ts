import { webauthnBeginLogin, webauthnFinishLogin } from '~/api/auth'
import { t } from '~/i18n'

export const passkeySupported = (): boolean =>
  typeof PublicKeyCredential !== 'undefined' && !!PublicKeyCredential.parseRequestOptionsFromJSON

export async function conditionalAvailable(): Promise<boolean> {
  try {
    return passkeySupported() && !!(await PublicKeyCredential.isConditionalMediationAvailable?.())
  } catch {
    return false
  }
}

export type PasskeyResult = { kind: 'ok'; token: string } | { kind: 'cancelled' } | { kind: 'error'; message: string }

/**
 * Passkey sign-in. An empty username means discoverable credentials (conditional
 * mediation autofill); a name restricts the ceremony to that user's passkeys.
 */
export async function passkeyLogin(username: string, conditional: boolean, signal: AbortSignal): Promise<PasskeyResult> {
  const begin = await webauthnBeginLogin(username)
  if (begin.code !== 200 || !begin.data) return { kind: 'error', message: begin.message }
  let cred: PublicKeyCredential
  try {
    const req: CredentialRequestOptions = {
      publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(begin.data.options.publicKey),
      signal,
    }
    if (conditional) req.mediation = 'conditional'
    cred = (await navigator.credentials.get(req)) as PublicKeyCredential
  } catch (e) {
    if (signal.aborted || (e instanceof DOMException && (e.name === 'AbortError' || e.name === 'NotAllowedError'))) {
      return { kind: 'cancelled' }
    }
    console.warn('passkey:', e) // the browser's own wording (English) stays in the console
    return { kind: 'error', message: t('login.passkey_failed') }
  }
  const fin = await webauthnFinishLogin(username, begin.data.session, JSON.stringify(cred.toJSON()))
  if (fin.code !== 200 || !fin.data?.token) return { kind: 'error', message: fin.message }
  return { kind: 'ok', token: fin.data.token }
}
