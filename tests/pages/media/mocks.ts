import { vi } from 'vitest'

// Leaf module (imports nothing of the app): the test files' vi.mock factories load it lazily.
export const api = { fsGet: vi.fn(), fsList: vi.fn(), fsVideoPreview: vi.fn() }
export const settings = { map: {} as Record<string, string> }
export const toasts = { error: vi.fn(), info: vi.fn(), success: vi.fn() }
