import { For } from 'solid-js'
import { t } from '~/i18n'
import { currentPlatform, playersFor, playerUrl, type ExternalPlayer } from '~/lib/players'
import { narrow } from '~/state/viewport'
import { openMenuFrom, openSheet } from '~/ui/Menu'
import type { ViewCtx } from './context'

const playerName = (p: ExternalPlayer) => (p.nameKey ? t(p.nameKey) : p.name)
const urlOf = (p: ExternalPlayer, ctx: ViewCtx) => playerUrl(p, { durl: ctx.link, name: ctx.data.name })

/** Players of this platform as links (the file's signed `/d` link filled into each scheme), for the can't-play panel. */
export function PlayerLinks(props: { ctx: ViewCtx }) {
  return <For each={playersFor(currentPlatform())}>{(p) => <a class="btn" href={urlOf(p, props.ctx)}>{playerName(p)}</a>}</For>
}

/** The 用其他播放器打开 menu: the same list. `before` runs first (the page's own player is paused). */
export function openPlayersMenu(e: MouseEvent, ctx: ViewCtx, before: () => void): void {
  const items = playersFor(currentPlatform()).map((p) => ({
    id: p.id,
    label: playerName(p),
    onSelect: () => {
      before()
      const a = document.createElement('a')
      a.href = urlOf(p, ctx)
      a.rel = 'noopener'
      document.body.append(a)
      a.click()
      a.remove()
    },
  }))
  if (narrow()) openSheet(items, t('viewer.players'), e.currentTarget as HTMLElement)
  else openMenuFrom(e, items)
}
