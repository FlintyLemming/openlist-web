import { encodePath, joinPath, normalizePath } from './path'

export interface LinkCtx {
  apiBase: string
  userBasePath: string
}

function fileUrl(prefix: string, ctx: LinkCtx, path: string, sign?: string): string {
  const base = ctx.apiBase.replace(/\/+$/, '')
  const url = base + prefix + encodePath(joinPath(ctx.userBasePath, path))
  return sign ? `${url}?sign=${sign}` : url
}

export const directUrl = (ctx: LinkCtx, path: string, sign?: string) => fileUrl('/d', ctx, path, sign)
export const proxyUrl = (ctx: LinkCtx, path: string, sign?: string) => fileUrl('/p', ctx, path, sign)

export function shareUrl(apiBase: string, sid: string, path: string, pwd: string): string {
  const base = apiBase.replace(/\/+$/, '')
  const url = `${base}/sd/${encodeURIComponent(sid)}${encodePath(normalizePath(path))}`
  return pwd ? `${url}?pwd=${encodeURIComponent(pwd)}` : url
}

function applyOps(ops: string, value: string): string {
  let u = value
  for (const o of [...ops.matchAll(/[eb]/g)].map((m) => m[0]).reverse()) {
    u = o === 'e' ? encodeURIComponent(u) : btoa(u)
  }
  return u
}

/**
 * Fills `$name`, `$url` and `$durl`; the latter two accept `e` / `b` operators
 * (`$e_url`, `$bedurl`) applied right to left. Only the first occurrence of
 * each placeholder is replaced, as in the old frontend.
 */
export function fillUrlTemplate(tpl: string, v: { url: string; durl: string; name: string }): string {
  return tpl
    .replace('$name', () => v.name)
    .replace(/\$([eb_]*)url/, (_, ops: string) => applyOps(ops, v.url))
    .replace(/\$([eb_]*)durl/, (_, ops: string) => applyOps(ops, v.durl))
}
