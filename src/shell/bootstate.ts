import { createSignal } from 'solid-js'
import { boot, logout } from '~/state/session'

export type BootInfo = Awaited<ReturnType<typeof boot>>

const [bootInfo, setBootInfo] = createSignal<BootInfo>({ initialized: true, meStatus: 'ok' })
export { bootInfo, setBootInfo }

/** Re-run the boot sequence (after login, init or a failed start) and publish the result. */
export async function reboot(): Promise<BootInfo> {
  const r = await boot()
  setBootInfo(r)
  return r
}

/** Sign out, then re-run boot so `me` is the guest (or null on 401) and the gate matches it. */
export async function signOut(): Promise<BootInfo> {
  await logout()
  return reboot()
}
