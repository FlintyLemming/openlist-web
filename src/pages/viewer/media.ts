import { extname } from '~/lib/path'

const REMUX = { flv: 'flv', m2ts: 'm2ts' } as const

/**
 * The mpegts.js type of a file whose container no browser opens by itself (FLV, MPEG-TS), though the H.264/AAC inside
 * plays once remuxed into Media Source, as the upstream frontend does; null for the rest.
 */
export function remuxType(name: string): (typeof REMUX)[keyof typeof REMUX] | null {
  const ext = extname(name)
  return Object.hasOwn(REMUX, ext) ? REMUX[ext as keyof typeof REMUX] : null
}

/**
 * Lets go of a media element for good: stops it, drops its source and aborts the download that is still running. A
 * removed `<video>` otherwise keeps playing and fetching until it is garbage collected.
 */
export function releaseMedia(el: HTMLMediaElement | undefined): void {
  if (!el) return
  el.pause()
  el.removeAttribute('src')
  el.load()
}

/**
 * Starts playback for an autoplay setting. A browser may refuse (no user interaction with the page yet, a tab that
 * never had one): then the player simply stays paused with its controls, rather than starting muted behind the
 * user's back.
 */
export function autoplay(el: HTMLMediaElement): void {
  void Promise.resolve(el.play()).catch(() => {})
}

/** `error.code` 3 (decode) and 4 (source not supported): the browser cannot play this file (spec §9.3). */
export const cannotPlay = (el: HTMLMediaElement): boolean => el.error?.code === 3 || el.error?.code === 4
