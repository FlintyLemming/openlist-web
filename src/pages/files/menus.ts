import type { Obj } from '~/api/types'
import { t } from '~/i18n'
import { clip } from '~/state/clipboard'
import { dir } from '~/state/files'
import { prefs, setPref } from '~/state/prefs'
import { search } from '~/state/search'
import { selectedObjs } from '~/state/selection'
import { can, permBit, settingBool } from '~/state/session'
import { narrow } from '~/state/viewport'
import type { MenuItem } from '~/ui/Menu'
import { actionById, runAction, type ActionCtx, type ActionId, type ActionTarget } from './actions'
import { pageFolder } from './location'

const targetOf = (sel: readonly Obj[]): ActionTarget =>
  sel.length === 0 ? 'blank' : sel.length > 1 ? 'multi' : sel[0]!.is_dir ? 'folder' : 'file'

/** What the actions see right now. Pass `target: 'blank'` for the folder-level actions (new, upload, paste). */
export function buildCtx(open?: (o: Obj) => void, target?: ActionTarget): ActionCtx {
  const selection = selectedObjs()
  const d = dir.data()
  // The folder on screen: the listing's, else the one the address resolved to (being listed, or asking for its
  // password). None while the address is still being resolved (never a file path): nothing may act in it yet.
  const folder = d?.path ?? pageFolder()
  return {
    dir: folder ?? '/',
    selection,
    write: d?.write ?? false,
    can,
    has: permBit,
    packageDownload: settingBool('package_download'),
    clip: clip(),
    target: target ?? targetOf(selection),
    open,
    readOnly: !!search.query(),
    pending: folder === null,
  }
}

/** Separator between neighbours from different groups. The key order is the menu order (spec §8.5). */
const GROUP: Record<ActionId, number> = {
  open: 0, openNewTab: 0, download: 1, packageDownload: 1, copyLink: 1, copyPath: 1, rename: 2, batchRename: 2,
  copyTo: 3, moveTo: 3, cut: 3, copy: 3, delete: 4, share: 5, decompress: 5, details: 5,
  mkdir: 6, newFile: 6, upload: 7, uploadFolder: 7, offlineDownload: 7, paste: 8, removeEmptyDirs: 8, refresh: 9, selectAll: 9,
}

/** Menu entries for `ids`, in order, skipping the ones the context does not allow; `after` runs once a chosen action is done. */
export function menuItems(ids: readonly ActionId[], c: ActionCtx, groups = true, after?: (id: ActionId) => void): MenuItem[] {
  const out: MenuItem[] = []
  let last = -1
  for (const id of ids) {
    const a = actionById(id)
    if (!a.when(c)) continue
    if (groups && out.length && GROUP[id] !== last) out.push({ separator: true })
    last = GROUP[id]
    out.push({
      id, label: t(a.label), icon: a.icon, shortcut: a.shortcut, danger: id === 'delete',
      onSelect: () => void runAction(id, c).then(() => after?.(id)),
    })
  }
  return out
}

/** The right-click menu, in the order of spec §8.5. */
export function contextMenu(c: ActionCtx, after?: (id: ActionId) => void): MenuItem[] {
  const all = Object.keys(GROUP) as ActionId[]
  const items = menuItems(all, c, true, after)
  return c.target === 'blank' ? [...items, ...(items.length ? [{ separator: true } as const] : []), ...viewItems({ dates: !narrow() })] : items
}

/** The toolbar's 上传 menu: files or a folder, then the two options every upload uses, remembered (spec §8.9). */
export function uploadMenu(c: ActionCtx): MenuItem[] {
  const opt = (key: 'uploadOverwrite' | 'uploadAsTask', label: string): MenuItem => ({
    id: key, label, checked: prefs[key], onSelect: () => setPref(key, !prefs[key]),
  })
  return [
    ...menuItems(['upload', 'uploadFolder'], c, false),
    { separator: true },
    opt('uploadOverwrite', t('upload.overwrite')),
    opt('uploadAsTask', t('upload.as_task')),
  ]
}

/**
 * List / grid and row height, shared by the toolbar's view menu and the blank-area menu. `dates: false` leaves out the
 * created-date column switch (the phone table has no date columns).
 */
export function viewItems(o: { dates?: boolean } = {}): MenuItem[] {
  const pick = (id: string, label: string, on: boolean, set: () => void): MenuItem => ({ id, label, checked: on, radio: true, onSelect: set })
  return [
    pick('list', t('view.list'), prefs.view === 'list', () => setPref('view', 'list')),
    pick('grid', t('view.grid'), prefs.view === 'grid', () => setPref('view', 'grid')),
    { separator: true },
    ...([24, 28, 36] as const).map((h) => pick(`row${h}`, t(`view.row${h}`), prefs.rowHeight === h, () => setPref('rowHeight', h))),
    ...(o.dates === false
      ? []
      : [{ separator: true } as const, { id: 'created', label: t('view.created'), checked: prefs.showCreated, onSelect: () => setPref('showCreated', !prefs.showCreated) }]),
  ]
}
