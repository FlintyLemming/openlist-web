import { createEffect, createSignal, For, Match, on, Show, Switch } from 'solid-js'
import { t } from '~/i18n'
import { fileKind } from '~/lib/filetype'
import { joinPath } from '~/lib/path'
import { dir, setStoredPassword } from '~/state/files'
import { prefs, setPref } from '~/state/prefs'
import { loc, navigate } from '~/state/router'
import { Button } from '~/ui/Button'
import { FileIcon } from '~/ui/FileIcon'
import { InfoBar, Spinner } from '~/ui/Feedback'
import { FolderTree } from '~/ui/FolderTree'
import { AddressBar } from './AddressBar'
import { EmptyState } from './EmptyState'
import { PasswordPrompt } from './PasswordPrompt'
import { StatusBar } from './StatusBar'

const MIN_TREE = 160
const MAX_TREE = 400

export function FilePage() {
  const path = () => loc().path
  const [dragW, setDragW] = createSignal<number | null>(null)
  const treeW = () => dragW() ?? prefs.treeWidth

  createEffect(
    on(path, (p) => {
      const pwd = loc().query.get('pwd')
      if (pwd) setStoredPassword(p, pwd)
      void dir.open(p)
    }),
  )

  const startDrag = (e: PointerEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = prefs.treeWidth
    const clamp = (x: number) => Math.min(MAX_TREE, Math.max(MIN_TREE, startW + x - startX))
    const move = (ev: PointerEvent) => setDragW(clamp(ev.clientX))
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setPref('treeWidth', clamp(ev.clientX))
      setDragW(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const onKeyResize = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    setPref('treeWidth', Math.min(MAX_TREE, Math.max(MIN_TREE, prefs.treeWidth + (e.key === 'ArrowRight' ? 16 : -16))))
  }

  return (
    <div class="fp">
      <AddressBar path={path()} onRefresh={() => void dir.open(path(), { refresh: true })}>
        {/* Task 11: search box */}
      </AddressBar>
      <div class="fp-tools">{/* Task 10: toolbar */}</div>
      <div class="fp-body">
        <Show when={!prefs.treeCollapsed}>
          <aside class="side" style={{ width: `${treeW()}px` }}>
            <FolderTree current={path()} onSelect={(p) => navigate(p)} />
          </aside>
          <div
            class="fp-split"
            role="separator"
            aria-orientation="vertical"
            aria-label={t('files.tree_resize')}
            aria-valuemin={MIN_TREE}
            aria-valuemax={MAX_TREE}
            aria-valuenow={treeW()}
            tabindex="0"
            onPointerDown={startDrag}
            onKeyDown={onKeyResize}
          />
        </Show>
        <section class="fp-main">
          <Switch>
            <Match when={dir.state().kind === 'loading'}>
              <div class="fp-center"><Spinner /></div>
            </Match>
            <Match when={dir.state().kind === 'need-password'}>
              <PasswordPrompt onSubmit={dir.submitPassword} />
            </Match>
            <Match when={dir.state().kind === 'no-storage'}>
              <EmptyState kind="no-storage" />
            </Match>
            <Match when={dir.state().kind === 'error'}>
              <div class="fp-center fp-fail">
                <InfoBar>{t('files.load_failed')}: {(dir.state() as { message: string }).message}</InfoBar>
                <Button variant="primary" onClick={() => void dir.retry()}>{t('common.retry')}</Button>
              </div>
            </Match>
            <Match when={dir.data()?.objs.length === 0 && !dir.data()?.hasMore}>
              <EmptyState kind="empty" />
            </Match>
            <Match when={dir.data()}>
              {/* Task 9 replaces this simple name list with the virtualized table. */}
              <ul class="fp-list">
                <For each={dir.data()!.objs}>
                  {(o) => (
                    <li>
                      <button type="button" onClick={() => o.is_dir && navigate(joinPath(path(), o.name))}>
                        <FileIcon kind={fileKind(o)} />
                        <span>{o.name}</span>
                      </button>
                    </li>
                  )}
                </For>
              </ul>
              <Show when={dir.data()!.hasMore}>
                <div class="fp-more"><Button onClick={() => void dir.loadMore()}>{t('files.load_more')}</Button></div>
              </Show>
            </Match>
          </Switch>
        </section>
      </div>
      <StatusBar count={dir.data() ? (dir.data()!.hasMore ? dir.data()!.total : dir.data()!.objs.length) : 0} details={dir.mountDetails(path())} />
    </div>
  )
}
