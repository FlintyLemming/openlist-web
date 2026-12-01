import { Match, Switch } from 'solid-js'
import { t } from '~/i18n'
import { search } from '~/state/search'
import { Button } from '~/ui/Button'
import { InfoBar, Spinner } from '~/ui/Feedback'
import { FileTable } from './FileTable'
import type { FileViewProps } from './view'

/** The content area while `?q=` is set: index search hits in the details table, further pages load on scroll. */
export function SearchResults(props: { view: FileViewProps }) {
  const failed = () => {
    const s = search.status()
    return s.kind === 'error' ? s.message : ''
  }
  return (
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
  )
}
