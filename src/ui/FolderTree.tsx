import { createEffect, For, on, Show, untrack } from 'solid-js'
import { createStore, reconcile } from 'solid-js/store'
import { fsDirs } from '~/api/fs'
import { t } from '~/i18n'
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

function TreeNode(props: Props & { path: string; name: string; depth: number; icon: 'folder' | 'nas' | 'cloud' }) {
  const open = () => prefs.expanded.includes(props.path)
  const node = () => nodes[props.path]
  createEffect(() => {
    pwdVersion() // a newly stored password retries a failed node
    if (open()) untrack(() => void loadChildren(props.path))
  })
  const toggle = (e: Event) => {
    e.stopPropagation()
    setPref('expanded', open() ? prefs.expanded.filter((p) => p !== props.path) : [...prefs.expanded, props.path])
  }
  const leaf = () => node()?.status === 'ready' && node()!.names.length === 0
  return (
    <>
      <div
        class="ti"
        classList={{ on: props.current === props.path }}
        style={{ 'padding-left': `${8 + props.depth * 14}px` }}
        role="treeitem"
        aria-selected={props.current === props.path}
        aria-expanded={leaf() ? undefined : open()}
        onClick={() => props.onSelect(props.path)}
        onContextMenu={(e) => {
          if (!props.onContextMenu) return
          e.preventDefault()
          props.onContextMenu(e, props.path)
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
          {(n) => <TreeNode {...props} path={joinPath(props.path, n)} name={n} depth={props.depth + 1} icon="folder" />}
        </For>
      </Show>
    </>
  )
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
  return (
    <div class="tree" role="tree" aria-label={t('files.tree')}>
      <div class="ti" classList={{ on: props.current === '/' }} role="treeitem" aria-selected={props.current === '/'} onClick={() => props.onSelect('/')}>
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
          {(n) => <TreeNode {...props} path={'/' + n} name={n} depth={1} icon={props.rootIconFor?.(n) ?? 'nas'} />}
        </For>
      </Show>
    </div>
  )
}
