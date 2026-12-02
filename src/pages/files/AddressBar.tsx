import { createMemo, createSignal, For, type JSX, Show } from 'solid-js'
import { t } from '~/i18n'
import { lastSegments, normalizePath } from '~/lib/path'
import { back, loc, navigate } from '~/state/router'
import { prefs, setPref } from '~/state/prefs'
import { setFilterText } from '~/state/search'
import { narrow } from '~/state/viewport'
import { IconButton } from '~/ui/Button'
import { TextInput } from '~/ui/Field'

/** Typed address: trim, collapse slashes, add a leading `/`, drop the trailing one. */
export function parseTypedPath(input: string): string {
  return normalizePath(input.trim())
}

type Props = {
  path: string
  onRefresh: () => void
  /** 上一级: the page's own, which selects the folder left (as Backspace does). */
  onUp: () => void
  /** Narrow screens: opens the folder tree drawer (`menuOpen` while it is open). */
  onMenu?: () => void
  menuOpen?: boolean
  /** Custom label for the root breadcrumb (share pages). */
  rootLabel?: string
  /** Custom navigation handler for breadcrumbs and typed paths (share pages). */
  go?: (path: string) => void
  /** Hides the folder-tree toggle and narrow drawer button (share pages). */
  noTree?: boolean
  children?: JSX.Element
}

/**
 * Address row: history buttons, clickable path segments (click empty space to type a path), room for the search box.
 * On a phone (spec §15): the tree's menu button and ↑, then the last two crumbs as one button that edits the path.
 */
export function AddressBar(props: Props) {
  const [editing, setEditing] = createSignal(false)
  const [text, setText] = createSignal('')
  const segs = () => props.path.split('/').filter(Boolean)
  const pathOf = (i: number) => '/' + segs().slice(0, i + 1).join('/')
  const tail = createMemo(() => lastSegments(props.path, 2))

  const nav = (p: string) => {
    if (p === props.path) setFilterText('')
    if (props.go) props.go(p)
    else navigate(p)
  }
  const rootName = () => props.rootLabel || t('files.root')

  const startEdit = () => {
    setText(props.path)
    setEditing(true)
  }
  const commit = () => {
    setEditing(false)
    const p = parseTypedPath(text())
    if (p !== props.path || loc().query.has('q')) nav(p)
  }

  const Crumbs = () => (
    <>
      <button type="button" class="seg" classList={{ last: segs().length === 0 }} onClick={() => nav('/')}>
        {rootName()}
      </button>
      <For each={segs()}>
        {(s, i) => (
          <>
            <span class="c">›</span>
            <button type="button" class="seg" classList={{ last: i() === segs().length - 1 }} onClick={() => nav(pathOf(i()))}>
              {s}
            </button>
          </>
        )}
      </For>
    </>
  )
  // The whole address is one target: easy to hit, and it reaches the editor from the keyboard too.
  const TapToEdit = () => (
    <button type="button" class="path-tap" title={props.path} onClick={startEdit}>
      <Show when={tail().cut}>
        <span class="c">…</span>
        <span class="c">›</span>
      </Show>
      <For each={tail().names}>
        {(n, i) => (
          <>
            <Show when={i() > 0}>
              <span class="c">›</span>
            </Show>
            <span class="pt" classList={{ last: i() === tail().names.length - 1 }}>
              {n || rootName()}
            </span>
          </>
        )}
      </For>
    </button>
  )

  return (
    <div class="bar1">
      <Show
        when={narrow()}
        fallback={
          <>
            <Show when={!props.noTree}>
              <IconButton icon="folder-tree" label={t('files.tree_toggle')} class="nb" aria-pressed={!prefs.treeCollapsed} onClick={() => setPref('treeCollapsed', !prefs.treeCollapsed)} />
            </Show>
            <IconButton icon="back" label={t('files.back')} class="nb" onClick={back} />
            <IconButton icon="forward" label={t('files.forward')} class="nb" onClick={() => history.forward()} />
          </>
        }
      >
        {/* Back and forward are the browser's own gestures on a phone. */}
        <Show when={!props.noTree}>
          <IconButton icon="menu" label={t('files.tree_open')} class="nb" aria-haspopup="dialog" aria-expanded={!!props.menuOpen} onClick={() => props.onMenu?.()} />
        </Show>
      </Show>
      <IconButton icon="up" label={t('files.up')} class="nb" disabled={props.path === '/'} onClick={() => props.onUp()} />
      <div class="path" onClick={(e) => e.target === e.currentTarget && startEdit()}>
        <Show when={editing()} fallback={<Show when={narrow()} fallback={<Crumbs />}><TapToEdit /></Show>}>
          <TextInput
            class="path-input"
            aria-label={t('files.address')}
            value={text()}
            onInput={setText}
            autofocus
            onFocus={(e) => e.currentTarget.select()}
            onBlur={() => setEditing(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.isComposing) commit()
              else if (e.key === 'Escape') setEditing(false)
            }}
          />
        </Show>
      </div>
      {/* 刷新 is in the ⋯ sheet on a phone. */}
      <Show when={!narrow()}>
        <IconButton icon="refresh" label={t('files.refresh')} class="nb" onClick={props.onRefresh} />
      </Show>
      {props.children}
    </div>
  )
}
