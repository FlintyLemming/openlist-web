import type { DictKey } from '~/i18n'

export type Platform = 'Windows' | 'MacOS' | 'Linux' | 'Android' | 'iOS'

/**
 * `scheme` is a template: `$durl` the signed download link, `$edurl` that link URL-encoded, `$b64url` its Base64
 * (iPlay), `$name` the file name.
 */
export interface ExternalPlayer {
  id: string
  name: string
  /** Interface text shown instead of `name` where the name is not a brand. */
  nameKey?: DictKey
  scheme: string
  platforms: Platform[]
}

const ALL: Platform[] = ['Windows', 'MacOS', 'Linux', 'Android', 'iOS']

/** The list and schemes of the old frontend (OpenList-Frontend v4.2.10, `src/utils/players.ts`), without its Emby entry. */
export const externalPlayers: ExternalPlayer[] = [
  { id: 'potplayer', name: 'PotPlayer', scheme: 'potplayer://$durl', platforms: ['Windows'] },
  { id: 'vlc', name: 'VLC', scheme: 'vlc://$durl', platforms: ALL },
  { id: 'mpv', name: 'MPV', scheme: 'mpv://$durl', platforms: ['Windows', 'MacOS', 'Linux'] },
  { id: 'iina', name: 'IINA', scheme: 'iina://weblink?url=$edurl', platforms: ['MacOS'] },
  { id: 'figplayer', name: 'Fig Player', scheme: 'figplayer://weblink?url=$edurl', platforms: ['MacOS', 'iOS'] },
  { id: 'omniplayer', name: 'OmniPlayer', scheme: 'omniplayer://weblink?url=$edurl', platforms: ['MacOS', 'iOS'] },
  { id: 'vivid', name: 'Vivid Player', scheme: 'vividplayer://play?url=$edurl', platforms: ['Windows'] },
  { id: 'infuse', name: 'Infuse', scheme: 'infuse://x-callback-url/play?url=$edurl', platforms: ['MacOS', 'iOS'] },
  { id: 'nplayer', name: 'nPlayer', scheme: 'nplayer-$durl', platforms: ['Android', 'iOS'] },
  { id: 'fileball', name: 'Fileball', scheme: 'filebox://play?url=$edurl', platforms: ['MacOS', 'iOS'] },
  { id: 'iplay', name: 'iPlay', scheme: 'iplay://play/any?type=url&url=$b64url', platforms: ['Windows', 'MacOS', 'Android', 'iOS'] },
  { id: 'mxplayer', name: 'MX Player', scheme: 'intent:$edurl#Intent;package=com.mxtech.videoplayer.ad;type=video/*;end', platforms: ['Android'] },
  { id: 'mxplayerpro', name: 'MX Player Pro', scheme: 'intent:$edurl#Intent;package=com.mxtech.videoplayer.pro;type=video/*;end', platforms: ['Android'] },
  { id: 'android', name: 'Android', nameKey: 'viewer.player_android', scheme: 'intent:$edurl#Intent;action=android.intent.action.VIEW;type=video/*;end', platforms: ['Android'] },
]

/** An iPad asks for the desktop site and says it is a Mac; only a touch screen gives it away. */
export function detectPlatform(ua: string, platform: string, maxTouchPoints: number): Platform {
  if (/Android/i.test(ua)) return 'Android'
  if (/iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(platform + ua) && maxTouchPoints > 1)) return 'iOS'
  if (/Mac/i.test(platform + ua)) return 'MacOS'
  if (/Win/i.test(platform + ua)) return 'Windows'
  return 'Linux'
}

export const currentPlatform = (): Platform => detectPlatform(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)

export const playersFor = (p: Platform): ExternalPlayer[] => externalPlayers.filter((x) => x.platforms.includes(p))

/** Base64 of the UTF-8 bytes (`btoa` alone only takes Latin-1). */
const base64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)))

/**
 * The link that opens the file in `p`. One pass over the template, every occurrence of a placeholder filled (as the
 * old frontend's `renderPlayerScheme` did; `fillUrlTemplate` fills the first only and does not know `$b64url`).
 */
export function playerUrl(p: ExternalPlayer, v: { durl: string; name: string }): string {
  return p.scheme.replace(/\$(b64url|edurl|durl|name)/g, (_, k: string) =>
    k === 'b64url' ? base64(v.durl) : k === 'edurl' ? encodeURIComponent(v.durl) : k === 'durl' ? v.durl : encodeURIComponent(v.name),
  )
}
