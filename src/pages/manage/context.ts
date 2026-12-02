type DirtyGuard = () => Promise<boolean> | boolean

let guard: DirtyGuard | null = null

export function setDirtyGuard(fn: DirtyGuard | null): void {
  guard = fn
}

export async function confirmLeave(): Promise<boolean> {
  if (!guard) return true
  return !!(await guard())
}
