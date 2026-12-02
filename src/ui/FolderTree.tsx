import { createEffect, createMemo, createSignal, For, on, onCleanup, Show, untrack } from 'solid-js'
import { createStore, reconcile } from 'solid-js/store'
import { fsDirs } from '~/api/fs'
import { t } from '~/i18n'
import { createLongPress } from '~/lib/longpress'
import { joinPath, normalizePath } from '~/lib/path'
import { pwdVersion, storedPasswordFor } from '~/state/files'
import { prefs, setPref } from '~/state/prefs'
import { onAccountReset } from '~/state/session'
import { FileIcon } from './FileIcon'
import { Icon } from './Icon'

type Node = { names: string[]; status: 'loading' | 'ready' | 'failed' }
const [nodes, setNodes] = createStore<Record<string, Node>>({})
/** Bumped when the account changes: answers asked for before that are the previous account's and are dropped. */
let epoch = 0

onAccountReset(() => {
  epoch++
  setNodes(reconcile({}))
})

async function loadChildren(path: string): Promise<void> {
  if (nodes[path] && nodes[path]!.status !== 'failed') return
  const mine = epoch
  setNodes(path, { names: [], status: 'loading' })
  const r = await fsDirs(path, storedPasswordFor(path))
  if (mine !== epoch) return
  if (r.code === 200) setNodes(path, { names: (r.data ?? []).map((d) => d.name), status: 'ready' })
  else setNodes(path, { names: [], status: 'failed' })
}

/** Forget loaded children so the next expand reloads them. Open nodes are not re-rendered: use `reloadTree` for those. */
export function resetTree(...paths: string[]): void {
  for (const p of paths) setNodes(p, undefined as never)
}

/**
 * Folders that were deleted, renamed, moved away or written over: their nodes and every node below go, and they are no
 * longer expanded, so a folder that later has the same name starts afresh (closed, its folders asked for again).
 */
export function forgetTree(paths: readonly string[]): void {
  const gone = paths.map(normalizePath).filter((p) => p !== '/')
  const under = (k: string) => gone.some((g) => k === g || k.startsWith(g + '/'))
  for (const k of Object.keys(nodes)) if (under(k)) setNodes(k, undefined as never)
  const keep = prefs.expanded.filter((p) => !under(p))
  if (keep.length !== prefs.expanded.length) setPref('expanded', keep)
}

/** Whether the tree's loaded listing of `path`'s parent still has it; undefined while that is not known. */
export function treeHas(path: string): boolean | undefined {
  const p = normalizePath(path)
  const parent = nodes[p.slice(0, p.lastIndexOf('/')) || '/']
  return parent?.status === 'ready' ? parent.names.includes(p.slice(p.lastIndexOf('/') + 1)) : undefined
}

/**
 * After a folder was created, renamed, moved or deleted under `paths`: re-fetch those that are open (keeping the
 * old names on screen until the answer arrives) and forget the closed ones. `deep` covers every loaded folder below too.
 */
export async function reloadTree(paths: readonly string[], deep = false): Promise<void> {
  const want = new Set(paths.map(normalizePath))
  if (deep) {
    for (const k of Object.keys(nodes)) if ([...want].some((p) => p === '/' || k.startsWith(p + '/'))) want.add(k)
  }
  await Promise.all(
    [...want].map(async (p) => {
      const n = nodes[p]
      if (!n) return
      if (p !== '/' && !prefs.expanded.includes(p)) return setNodes(p, undefined as never)
      const mine = epoch
      const r = await fsDirs(p, storedPasswordFor(p))
      if (r.code === 200 && mine === epoch) setNodes(p, { names: (r.data ?? []).map((d) => d.name), status: 'ready' })
    }),
  )
}

type Props = {
  current: string
  onSelect: (path: string) => void
  rootIconFor?: (name: string) => 'nas' | 'cloud'
  /** Right click (or a long press) on a folder node; the root node keeps the browser's menu. */
  onContextMenu?: (e: MouseEvent, path: string) => void
}
type TreePress = {
  start(e: PointerEvent, path: string): void
  contextMenu(e: MouseEvent): boolean
  takeClick(): boolean
  reset(): void
}

/** Long-press tracking for tree nodes: 500 ms held still fires `onContextMenu` as a touch event (opening a bottom sheet). */
function createTreePress(fire: (e: MouseEvent, path: string) => void): TreePress {
  let swallow = false
  let lastX = 0
  let lastY = 0
  const lp = createLongPress((path) => {
    swallow = true
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: lastX, clientY: lastY })
    Object.defineProperty(ev, 'pointerType', { value: 'touch' })
    fire(ev, path)
  })
  const move = (e: PointerEvent) => lp.move(e.pointerId, e.clientX, e.clientY)
  const up = (e: PointerEvent) => {
    lp.up(e.pointerId)
    if (!lp.active) unwatch()
  }
  const drop = () => {
    lp.end()
    unwatch()
  }
  const other = () => lp.cancel()
  const scrolled = () => lp.cancel()
  const opts = { capture: true } as const
  const watch = () => {
    window.addEventListener('pointermove', move, opts)
    window.addEventListener('pointerup', up, opts)
    window.addEventListener('pointercancel', drop, opts)
    window.addEventListener('pointerdown', other, opts)
    document.addEventListener('scroll', scrolled, opts)
  }
  function unwatch() {
    window.removeEventListener('pointermove', move, opts)
    window.removeEventListener('pointerup', up, opts)
    window.removeEventListener('pointercancel', drop, opts)
    window.removeEventListener('pointerdown', other, opts)
    document.removeEventListener('scroll', scrolled, opts)
  }
  onCleanup(drop)

  return {
    start(e, path) {
      if ((e.target as Element | null)?.closest('.ar')) return
      swallow = false
      lastX = e.clientX
      lastY = e.clientY
      lp.down(e.pointerId, path, e.clientX, e.clientY)
      watch()
    },
    contextMenu(e) {
      if (lp.active) {
        lp.fire()
        return true
      }
      return (e as PointerEvent).pointerType === 'touch' && swallow
    },
    takeClick() {
      const s = swallow
      swallow = false
      return s
    },
    reset() {
      swallow = false
    },
  }
}

/** What every node needs from the tree around it: the one Tab stop, where focus is, and touch long-press tracking. */
type Roving = { stop: string; onFocusPath: (path: string) => void; press: TreePress }

const setOpen = (path: string, open: boolean) => {
  if (open !== prefs.expanded.includes(path)) setPref('expanded', open ? [...prefs.expanded, path] : prefs.expanded.filter((p) => p !== path))
}

/** Whether `path` has a row on screen: every folder above it is open and lists it. */
function shown(path: string): boolean {
  let at = '/'
  for (const name of path.split('/').filter(Boolean)) {
    if ((at !== '/' && !prefs.expanded.includes(at)) || !nodes[at]?.names.includes(name)) return false
    at = joinPath(at, name)
  }
  return true
}

function TreeNode(props: Props & Roving & { path: string; name: string; depth: number; pos: number; size: number; icon: 'folder' | 'nas' | 'cloud' }) {
  const open = () => prefs.expanded.includes(props.path)
  const node = () => nodes[props.path]
  createEffect(() => {
    pwdVersion() // a newly stored password retries a failed node
    if (open()) untrack(() => void loadChildren(props.path))
  })
  const toggle = (e: Event) => {
    e.stopPropagation()
    setOpen(props.path, !open())
  }
  const leaf = () => node()?.status === 'ready' && node()!.names.length === 0
  return (
    <>
      <div
        class="ti"
        classList={{ on: props.current === props.path }}
        style={{ 'padding-left': `${8 + props.depth * 14}px` }}
        role="treeitem"
        data-path={props.path}
        tabindex={props.stop === props.path ? 0 : -1}
        aria-level={props.depth + 1}
        aria-setsize={props.size}
        aria-posinset={props.pos}
        aria-selected={props.current === props.path}
        aria-expanded={leaf() ? undefined : open()}
        onFocus={() => props.onFocusPath(props.path)}
        onPointerDown={(e) => {
          if (!props.onContextMenu) return
          if (e.pointerType === 'touch') props.press.start(e, props.path)
          else props.press.reset()
        }}
        onClick={() => {
          if (props.press.takeClick()) return
          props.onSelect(props.path)
        }}
        onContextMenu={(e) => {
          if (!props.onContextMenu) return
          e.preventDefault()
          if (!props.press.contextMenu(e)) props.onContextMenu(e, props.path)
        }}
      >
        <span class="ar" onClick={toggle}>
          <Show when={!leaf()}>
            <Icon name={open() ? 'chevron-down' : 'chevron-right'} size={12} />
          </Show>
        </span>
        <FileIcon kind={props.icon} />
        <span class="tn">{props.name}</span>
      </div>
      <Show when={open() && node()}>
        <For each={node()!.names}>
          {(n, i) => (
            <TreeNode {...props} path={joinPath(props.path, n)} name={n} depth={props.depth + 1} pos={i() + 1} size={node()?.names.length ?? 0} icon="folder" />
          )}
        </For>
      </Show>
    </>
  )
}

/**
 * Tree keys (WAI-ARIA tree view): ↑/↓ the folders shown, Home/End the first and last, → opens a folder or goes to its
 * first folder, ← closes it or goes to its parent, Enter and Space pick it (in a dialog, Enter also confirms it).
 */
function treeKeys(onSelect: (path: string) => void) {
  return (e: KeyboardEvent & { currentTarget: HTMLElement }) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[role=treeitem]')
    if (!el || e.altKey || e.ctrlKey || e.metaKey) return // Alt+← is the browser's Back
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=treeitem]')]
    const i = all.indexOf(el)
    const path = el.dataset.path!
    const level = (n: HTMLElement | undefined) => Number(n?.getAttribute('aria-level') ?? 0)
    const expanded = el.getAttribute('aria-expanded')
    let to: HTMLElement | undefined
    switch (e.key) {
      case 'ArrowDown': to = all[i + 1]; break
      case 'ArrowUp': to = all[i - 1]; break
      case 'Home': to = all[0]; break
      case 'End': to = all[all.length - 1]; break
      case 'ArrowRight':
        if (expanded === 'false') setOpen(path, true)
        else if (expanded === 'true' && level(all[i + 1]) > level(el)) to = all[i + 1]
        break
      case 'ArrowLeft':
        if (expanded === 'true' && path !== '/') setOpen(path, false)
        else to = all.slice(0, i).reverse().find((n) => level(n) < level(el))
        break
      case 'Enter':
      case ' ':
        onSelect(path)
        break
      default:
        return
    }
    e.preventDefault()
    to?.focus()
  }
}

/** Lazy folder tree rooted at `/`; ancestors of `current` expand automatically. */
export function FolderTree(props: Props) {
  createEffect(
    on(
      () => props.current,
      (cur) => {
        const segs = cur.split('/').filter(Boolean)
        const ancestors = segs.slice(0, -1).map((_, i) => '/' + segs.slice(0, i + 1).join('/'))
        const missing = ancestors.filter((p) => !prefs.expanded.includes(p))
        if (missing.length) setPref('expanded', [...prefs.expanded, ...missing])
      },
    ),
  )
  createEffect(() => {
    pwdVersion()
    untrack(() => void loadChildren('/'))
  })
  // Roving tabindex: the folder last focused is the tree's one Tab stop while it is shown, else the current folder.
  const [focused, setFocused] = createSignal(props.current)
  createEffect(on(() => props.current, (c) => setFocused(c), { defer: true }))
  const stop = createMemo(() => (shown(focused()) ? focused() : shown(props.current) ? props.current : '/'))
  const press = createTreePress((e, path) => props.onContextMenu?.(e, path))
  return (
    <div class="tree" role="tree" aria-label={t('files.tree')} onKeyDown={treeKeys((p) => props.onSelect(p))}>
      <div
        class="ti"
        classList={{ on: props.current === '/' }}
        role="treeitem"
        data-path="/"
        tabindex={stop() === '/' ? 0 : -1}
        aria-level={1}
        aria-setsize={1}
        aria-posinset={1}
        aria-expanded="true"
        aria-selected={props.current === '/'}
        onFocus={() => setFocused('/')}
        onClick={() => props.onSelect('/')}
      >
        <span class="ar" />
        <FileIcon kind="folder" />
        <span class="tn">{t('files.root')}</span>
      </div>
      <Show when={nodes['/']?.status === 'failed'}>
        <div class="ti tree-fail">
          <span class="tn">{t('files.load_failed')}</span>
          <button type="button" class="seg" onClick={() => void loadChildren('/')}>{t('common.retry')}</button>
        </div>
      </Show>
      <Show when={nodes['/']}>
        <For each={nodes['/']!.names}>
          {(n, i) => (
            <TreeNode
              {...props}
              stop={stop()}
              onFocusPath={setFocused}
              press={press}
              path={'/' + n}
              name={n}
              depth={1}
              pos={i() + 1}
              size={nodes['/']?.names.length ?? 0}
              icon={props.rootIconFor?.(n) ?? 'nas'}
            />
          )}
        </For>
      </Show>
    </div>
  )
}
