import { fetchOk, HttpError } from '~/api/raw'
import type { ViewCtx } from './context'
import { webPage } from './kind'

/** The storage only hands out its own link, and that link cannot be read from a web page (no CORS, expired, no link). */
export class DirectBlocked extends Error {}

/**
 * The file's bytes, also from storages that refuse proxying (403 on `/p`: they only hand out direct links): those are
 * read from the storage's own link, which works when the storage allows other sites to read it (CORS). Nothing of ours
 * goes along: no token, no cookies, no referrer (some storages turn down requests that carry one). Past the cache: an
 * answer cached when a frame or an image asked for the same link lacks the CORS headers, and the read would be refused.
 */
export async function bytesOrDirect(ctx: ViewCtx, signal: AbortSignal): Promise<ArrayBuffer> {
  try {
    return await ctx.bytes(signal)
  } catch (e) {
    if (signal.aborted || ctx.inArchive || !(e instanceof HttpError) || e.status !== 403) throw e
  }
  const raw = ctx.data.raw_url
  if (!raw || !webPage(raw)) throw new DirectBlocked()
  try {
    const r = await fetchOk(raw, { signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' })
    return await r.arrayBuffer()
  } catch (e) {
    if (signal.aborted) throw e
    throw new DirectBlocked(undefined, { cause: e })
  }
}
