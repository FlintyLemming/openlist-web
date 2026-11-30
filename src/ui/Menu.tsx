import { createSignal, For, onCleanup, onMount, Show } from 'solid-js'
import { render } from 'solid-js/web'
import { clampMenuPosition } from '~/lib/menu-position'
import { Icon, type IconName } from './Icon'

export type MenuItem =
  | { id: string; label: string; icon?: IconName; shortcut?: string; disabled?: boolean; danger?: boolean; onSelect: () => void }
  | { separator: true }

type Entry = Exclude<MenuItem, { separator: true }>

let current: { dispose: () => void; host: HTMLElement } | null = null

export function closeMenu(): void {
  const c = current
  current = null
  c?.dispose()
  c?.host.remove()
}

type MenuOpts = { sheet?: boolean; label?: string }

function MenuView(props: MenuOpts & { x: number; y: number; items: MenuItem[]; opener: HTMLElement | null }) {
  const [pos, setPos] = createSignal({ x: props.x, y: props.y })
  const [active, setActive] = createSignal(-1)
  let el!: HTMLDivElement
  let scrim: HTMLDivElement | undefined

  const enabled = () => props.items.flatMap((it, i) => ('separator' in it || it.disabled ? [] : [i]))
  const move = (dir: 1 | -1) => {
    const idx = enabled()
    if (!idx.length) return
    const at = idx.indexOf(active())
    const next = at < 0 ? (dir > 0 ? 0 : idx.length - 1) : (at + dir + idx.length) % idx.length
    setActive(idx[next]!)
  }
  const select = (it: Entry) => {
    if (it.disabled) return
    closeMenu()
    it.onSelect()
  }

  onMount(() => {
    if (!props.sheet) setPos(clampMenuPosition(props.x, props.y, el.offsetWidth, el.offsetHeight, window.innerWidth, window.innerHeight))
    el.focus({ preventScroll: true })
    // A sheet's scrim counts as inside: closing on its press would let the tap's click land on the page underneath.
    const outside = (e: Event) => {
      if (!(scrim ?? el).contains(e.target as Node)) closeMenu()
    }
    const scroll = (e: Event) => {
      if (!el.contains(e.target as Node)) closeMenu()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('scroll', scroll, true)
    window.addEventListener('blur', closeMenu)
    window.addEventListener('resize', closeMenu)
    onCleanup(() => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('scroll', scroll, true)
      window.removeEventListener('blur', closeMenu)
      window.removeEventListener('resize', closeMenu)
      props.opener?.focus?.({ preventScroll: true })
    })
  })

  const onKeyDown = (e: KeyboardEvent) => {
    const idx = enabled()
    switch (e.key) {
      case 'ArrowDown': move(1); break
      case 'ArrowUp': move(-1); break
      case 'Home': if (idx.length) setActive(idx[0]!); break
      case 'End': if (idx.length) setActive(idx[idx.length - 1]!); break
      case 'Enter':
      case ' ': {
        const it = props.items[active()]
        if (it && !('separator' in it)) select(it)
        break
      }
      case 'Escape': closeMenu(); break
      case 'Tab': closeMenu(); return
      default: return
    }
    e.preventDefault()
    e.stopPropagation()
  }

  const menu = (
    <div
      ref={el}
      class="menu"
      classList={{ sheet: !!props.sheet }}
      role="menu"
      aria-label={props.label}
      tabindex="-1"
      style={props.sheet ? undefined : { left: `${pos().x}px`, top: `${pos().y}px` }}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      <For each={props.items}>
        {(it, i) =>
          'separator' in it ? (
            <div class="menu-sep" role="separator" />
          ) : (
            <div
              class="menu-item"
              classList={{ active: active() === i(), danger: it.danger, disabled: it.disabled }}
              role="menuitem"
              aria-disabled={it.disabled ? 'true' : undefined}
              onMouseEnter={() => !it.disabled && setActive(i())}
              onClick={() => select(it)}
            >
              <span class="menu-ico">
                <Show when={it.icon}>{(n) => <Icon name={n()} size={14} />}</Show>
              </span>
              <span class="menu-label">{it.label}</span>
              <Show when={it.shortcut}>
                <span class="menu-key">{it.shortcut}</span>
              </Show>
            </div>
          )
        }
      </For>
    </div>
  )
  if (!props.sheet) return menu
  return (
    <div
      ref={scrim}
      class="sheet-scrim"
      onMouseDown={(e) => e.target === e.currentTarget && e.preventDefault()}
      onClick={(e) => e.target === e.currentTarget && closeMenu()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {menu}
    </div>
  )
}

/** Opens a context/dropdown menu at a point, or below a DOMRect anchor; `sheet` shows it as a bottom sheet instead. */
export function openMenu(anchor: { x: number; y: number } | DOMRect, items: MenuItem[], o: MenuOpts = {}): void {
  closeMenu()
  const x = 'left' in anchor ? anchor.left : anchor.x
  const y = 'bottom' in anchor ? anchor.bottom : anchor.y
  const host = document.createElement('div')
  document.body.append(host)
  const opener = document.activeElement as HTMLElement | null
  const dispose = render(() => <MenuView x={x} y={y} items={items} opener={opener} sheet={o.sheet} label={o.label} />, host)
  current = { dispose, host }
}

/** The same menu, full width at the bottom over a scrim (narrow and touch screens, spec §8.4, §15). It appears at once. */
export const openSheet = (items: MenuItem[], label?: string): void => openMenu({ x: 0, y: 0 }, items, { sheet: true, label })
