import { Match, Show, Switch } from 'solid-js'
import { t } from '~/i18n'
import { navigate } from '~/state/router'
import { search } from '~/state/search'
import { narrow } from '~/state/viewport'
import { Button } from '~/ui/Button'
import { InfoBar, Spinner } from '~/ui/Feedback'
import { FileTable } from './FileTable'
import type { FileViewProps } from './view'

/** The content area while `?q=` is set: index search hits in the details table, further pages load on scroll. */
export function SearchResults(props: { view: FileViewProps; q?: string; onExit?: () => void }) {
  const failed = () => {
    const s = search.status()
    return s.kind === 'error' ? s.message : ''
  }
  const kw = () => props.q ?? search.query()?.keywords ?? ''
  const exit = () => {
    if (props.onExit) props.onExit()
    else if (search.query()) navigate(search.query()!.parent)
  }
  return (
    <>
      <Show when={narrow() && kw()}>
        <div class="search-bar">
          <span class="search-bar-q">{t('search.banner', { q: kw() })}</span>
          <Button onClick={exit}>{t('search.exit')}</Button>
        </div>
      </Show>
      <Switch>
        <Match when={search.status().kind === 'error'}>
          <div class="fp-center fp-fail">
            <InfoBar role="alert">{t('search.failed')}: {failed()}</InfoBar>
            <Button variant="primary" onClick={() => void search.retry()}>{t('common.retry')}</Button>
          </div>
        </Match>
        <Match when={search.status().kind === 'loading'}>
          <div class="fp-center"><Spinner /></div>
        </Match>
        <Match when={props.view.objs.length === 0}>
          <div class="empty"><div class="empty-title">{t('search.none')}</div></div>
        </Match>
        <Match when={true}>
          <FileTable {...props.view} />
        </Match>
      </Switch>
    </>
  )
}
