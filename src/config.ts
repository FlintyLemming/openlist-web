export interface AppConfig {
  apiBase: string
  basePath: string
  assetBase: string
}

type RawConfig = { cdn?: string; base_path?: string; api?: string }

// The backend substitutes quoted strings for `undefined`; in dev some values may
// remain unset or arrive as the literal string 'undefined'.
function unset(v: string | undefined): v is undefined {
  return v === undefined || v === 'undefined'
}

export function resolveConfig(raw: RawConfig | undefined, origin: string): AppConfig {
  const bp = unset(raw?.base_path) ? '/' : raw!.base_path!
  const basePath = '/' + bp.replace(/^\/+|\/+$/g, '')
  const prefix = basePath === '/' ? '' : basePath
  const apiBase = unset(raw?.api) || raw!.api === '' ? origin + prefix : raw!.api!.replace(/\/+$/, '')
  const assetBase = unset(raw?.cdn) ? prefix : raw!.cdn!
  return { apiBase, basePath, assetBase }
}

export const appConfig: AppConfig = resolveConfig(
  typeof window === 'undefined' ? undefined : window.OPENLIST_CONFIG,
  typeof location === 'undefined' ? '' : location.origin,
)
