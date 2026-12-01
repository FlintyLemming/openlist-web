import type { Obj } from '~/api/types'
import { createTypeahead, findByPrefix } from '~/lib/typeahead'
import { dispatchSel, sel, selectedObjs, visibleObjs, visibleOrder } from '~/state/selection'
import type { ActionId } from './actions'
import { fileKeymap } from './keyboard'
import { readmeSelection, type FileViewApi } from './view'

/** Keydown handler for the file list: runs `fileKeymap` against the selection store and keeps the cursor in view. */
export function createListKeys(o: { view: () => FileViewApi | undefined; open: (obj: Obj) => void; up: () => void; act: (id: ActionId) => void }) {
  const typeahead = createTypeahead()
  const reveal = (name: string | null) => {
    if (name !== null) o.view()?.reveal(name)
  }

  const jump = (ch: string) => {
    const word = typeahead(ch)
    const order = visibleOrder()
    const cur = sel().cursor
    // While a word grows the current item may still match; a fresh key moves on past it.
    const from = word.length > 1 && cur !== null ? (order[order.indexOf(cur) - 1] ?? null) : cur
    const name = findByPrefix(order, word, from)
    if (name === null) return
    dispatchSel({ t: 'click', name })
    reveal(name)
  }

  return (e: KeyboardEvent) => {
    const r = fileKeymap(e, o.view()?.metrics())
    if (!r) return
    const text = readmeSelection()
    // Text selected (or clicked) in the header or readme: copying it, or selecting all, is the browser's business.
    if (text && 'command' in r && (r.command === 'copy' || r.command === 'cut' || r.command === 'selectAll')) return
    text?.removeAllRanges() // any other key the list takes moves the user back to the files
    if ('action' in r) {
      dispatchSel(r.action)
      if (r.action.t !== 'all' && r.action.t !== 'clear') reveal(sel().cursor)
    } else if ('type' in r) {
      jump(r.type)
    } else if (r.command === 'open') {
      const name = sel().cursor ?? [...sel().selected][0]
      const obj = visibleObjs().find((x) => x.name === name)
      if (obj) o.open(obj)
    } else if (r.command === 'up') {
      o.up()
    } else if (r.command === 'selectAll') {
      dispatchSel({ t: 'all' })
    } else {
      // F2 on several items is a batch rename, as in Explorer.
      o.act(r.command === 'rename' && selectedObjs().length > 1 ? 'batchRename' : r.command)
    }
    e.preventDefault()
  }
}
