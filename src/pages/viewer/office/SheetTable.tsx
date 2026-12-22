import { createSignal, For, Show } from 'solid-js'
import { t } from '~/i18n'

/** What is shown of a sheet at most: a table this size still draws at once. */
export const MAX_ROWS = 1000
export const MAX_COLS = 60

export interface Cell {
  text: string
  /** Numbers and dates are right-aligned, as in a spreadsheet. */
  num: boolean
  colSpan?: number
  rowSpan?: number
}
/** `null`: covered by a merged cell. */
export interface Sheet {
  name: string
  cols: string[]
  rows: (Cell | null)[][]
  /** Some rows or columns are left out. */
  cut: boolean
}

/** A workbook as plain tables, one tab per sheet. Every cell is text: nothing of the file becomes markup. */
export function SheetTable(props: { sheets: Sheet[] }) {
  const [at, setAt] = createSignal(0)
  const sheet = () => props.sheets[at()]
  return (
    <div class="vw-sheet">
      <Show when={sheet()?.cut}>
        <div class="vw-sheet-cut" role="status">{t('viewer.sheet_cut', { rows: MAX_ROWS, cols: MAX_COLS })}</div>
      </Show>
      <Show when={sheet()?.rows.length ? sheet() : null} keyed fallback={<div class="vw-sheet-none">{t('viewer.sheet_empty')}</div>}>
        {(s) => (
          <div class="vw-sheet-body" tabindex="0" role="region" aria-label={s.name}>
            <table>
              <thead>
                <tr>
                  <th />
                  <For each={s.cols}>{(c) => <th scope="col">{c}</th>}</For>
                </tr>
              </thead>
              <tbody>
                <For each={s.rows}>
                  {(row, r) => (
                    <tr>
                      <th scope="row">{r() + 1}</th>
                      <For each={row}>
                        {(c) => c && <td classList={{ num: c.num }} colspan={c.colSpan} rowspan={c.rowSpan}>{c.text}</td>}
                      </For>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        )}
      </Show>
      <Show when={props.sheets.length > 1}>
        <div class="vw-sheet-tabs" role="group" aria-label={t('viewer.sheets')}>
          <For each={props.sheets}>
            {(s, i) => <button type="button" aria-pressed={at() === i()} onClick={() => setAt(i())}>{s.name}</button>}
          </For>
        </div>
      </Show>
    </div>
  )
}
