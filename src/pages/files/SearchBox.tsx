import { createEffect, createSignal, Show } from 'solid-js'
import { t } from '~/i18n'
import { basename } from '~/lib/path'
import { navigate } from '~/state/router'
import { filterText, setFilterText } from '~/state/search'
import { setting } from '~/state/session'
import { Icon } from '~/ui/Icon'

/** Address-row search (spec §8.7): typing filters the open folder at once; with an index, a menu item searches below it. */
export function SearchBox(props: { path: string; q: string }) {
  const [text, setText] = createSignal(props.q)
  const [open, setOpen] = createSignal(false)
  let input!: HTMLInputElement
  const indexed = () => !!setting('search_index') && setting('search_index') !== 'none'
  const searching = () => !!props.q
  const dirName = () => (props.path === '/' ? t('files.root') : basename(props.path))

  // The box shows the keywords of a search, else whatever filters the folder (cleared when the folder changes).
  createEffect(() => setText(props.q || filterText()))

  const run = () => {
    const q = text().trim()
    if (!q) {
      if (searching()) clear()
      return
    }
    if (!indexed()) return
    setOpen(false)
    navigate(props.path, { query: { q } })
  }
  const clear = () => {
    setText('')
    setFilterText('')
    setOpen(false)
    if (searching()) navigate(props.path)
  }

  return (
    <div class="search">
      <Icon name="search" />
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-label={t('search.placeholder')}
        aria-expanded={open() && indexed() && !!text().trim()}
        aria-haspopup="listbox"
        autocomplete="off"
        spellcheck={false}
        placeholder={t('search.placeholder')}
        value={text()}
        onInput={(e) => {
          const v = e.currentTarget.value
          setText(v)
          setOpen(true)
          if (!searching()) setFilterText(v) // in search mode nothing happens until Enter
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.isComposing) return
          if (e.key === 'Enter') run()
          else if (e.key === 'Escape') clear()
        }}
      />
      <Show when={text() || searching()}>
        <button
          type="button"
          class="search-clear"
          title={t('search.clear')}
          aria-label={t('search.clear')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => clear()}
        >
          <Icon name="close" size={13} />
        </button>
      </Show>
      <Show when={open() && indexed() && text().trim()}>
        <div class="search-menu" role="listbox">
          {/* pointerdown fires before the input's blur closes the menu on both mouse and iOS touch */}
          <button
            type="button"
            class="search-opt"
            role="option"
            aria-selected="true"
            onPointerDown={(e) => {
              e.preventDefault()
              run()
            }}
            onMouseDown={(e) => e.preventDefault()}
          >
            <Icon name="search" />
            <span>{t('search.in_folder', { dir: dirName() })}</span>
          </button>
        </div>
      </Show>
    </div>
  )
}
