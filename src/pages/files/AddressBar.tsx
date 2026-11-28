import { createSignal, For, type JSX, Show } from 'solid-js'
import { t } from '~/i18n'
import { dirname, normalizePath } from '~/lib/path'
import { back, navigate } from '~/state/router'
import { prefs, setPref } from '~/state/prefs'
import { IconButton } from '~/ui/Button'
import { TextInput } from '~/ui/Field'

/** Typed address: trim, collapse slashes, add a leading `/`, drop the trailing one. */
export function parseTypedPath(input: string): string {
  return normalizePath(input.trim())
}

type Props = { path: string; onRefresh: () => void; children?: JSX.Element }

/** Address row: history buttons, clickable path segments (click empty space to type a path), room for the search box. */
export function AddressBar(props: Props) {
  const [editing, setEditing] = createSignal(false)
  const [text, setText] = createSignal('')
  const segs = () => props.path.split('/').filter(Boolean)
  const pathOf = (i: number) => '/' + segs().slice(0, i + 1).join('/')

  const startEdit = () => {
    setText(props.path)
    setEditing(true)
  }
  const commit = () => {
    setEditing(false)
    const p = parseTypedPath(text())
    if (p !== props.path) navigate(p)
  }

  return (
    <div class="bar1">
      <IconButton icon="folder-tree" label={t('files.tree_toggle')} class="nb" aria-pressed={!prefs.treeCollapsed} onClick={() => setPref('treeCollapsed', !prefs.treeCollapsed)} />
      <IconButton icon="back" label={t('files.back')} class="nb" onClick={back} />
      <IconButton icon="forward" label={t('files.forward')} class="nb" onClick={() => history.forward()} />
      <IconButton icon="up" label={t('files.up')} class="nb" disabled={props.path === '/'} onClick={() => navigate(dirname(props.path))} />
      <div class="path" onClick={(e) => e.target === e.currentTarget && startEdit()}>
        <Show
          when={editing()}
          fallback={
            <>
              <button type="button" class="seg" classList={{ last: segs().length === 0 }} onClick={() => navigate('/')}>
                {t('files.root')}
              </button>
              <For each={segs()}>
                {(s, i) => (
                  <>
                    <span class="c">›</span>
                    <button type="button" class="seg" classList={{ last: i() === segs().length - 1 }} onClick={() => navigate(pathOf(i()))}>
                      {s}
                    </button>
                  </>
                )}
              </For>
            </>
          }
        >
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
      <IconButton icon="refresh" label={t('files.refresh')} class="nb" onClick={props.onRefresh} />
      {props.children}
    </div>
  )
}
