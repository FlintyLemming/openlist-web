import type { Obj } from '~/api/types'
import { appConfig } from '~/config'
import type { DictKey } from '~/i18n'
import { fileKind } from '~/lib/filetype'
import { joinPath } from '~/lib/path'
import type { Clip } from '~/state/clipboard'
import { hrefFor, navigate } from '~/state/router'
import { dispatchSel } from '~/state/selection'
import { Perm } from '~/state/session'
import type { IconName } from '~/ui/Icon'
import * as ops from './fileOps'
import * as lazyOps from './lazyOps'
import { refreshDirs } from './ops'

export type ActionTarget = 'file' | 'folder' | 'multi' | 'blank'

export interface ActionCtx {
  /** The folder on screen. */
  dir: string
  selection: Obj[]
  /** The folder's meta allows writing (`/fs/list` -> `write`), regardless of the user's write bit. */
  write: boolean
  can: (p: Perm) => boolean
  /** Raw permission bit (even for admins: backend checks OfflineDownload, Decompress, and Share bits directly); defaults to `can`. */
  has?: (p: Perm) => boolean
  /** Site setting `package_download`; defaults to true when omitted. */
  packageDownload?: boolean
  clip: Clip | null
  target: ActionTarget
  /**
   * Opens a file or folder; the file page supplies it so entering a folder keeps keyboard focus. `edit` opens a file in
   * the viewer's editor; `dir` is the folder `o` is in (ignored once the page shows another folder).
   */
  open?: (o: Obj, how?: { edit?: boolean; dir?: string }) => void
  /** Search results are on screen: only actions that read are offered. */
  readOnly?: boolean
  /** The folder on screen is not known yet (the address is still being resolved): what acts in it stays greyed. */
  pending?: boolean
}

export type ActionId =
  | 'open' | 'openNewTab' | 'download' | 'packageDownload' | 'copyLink' | 'copyPath' | 'rename' | 'batchRename' | 'copyTo' | 'moveTo' | 'cut' | 'copy'
  | 'paste' | 'delete' | 'share' | 'decompress' | 'details' | 'mkdir' | 'newFile' | 'upload' | 'uploadFolder' | 'offlineDownload' | 'removeEmptyDirs' | 'refresh' | 'selectAll'

export interface FileAction {
  id: ActionId
  label: DictKey
  icon?: IconName
  shortcut?: string
  /** The user may do this here at all (decides whether the toolbar shows the button). */
  perm(c: ActionCtx): boolean
  /** `perm` and the selection fits (decides whether the button is live or greyed). */
  when(c: ActionCtx): boolean
  run(c: ActionCtx): void | Promise<void>
}

const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'
const canWrite = (c: ActionCtx) => c.can(Perm.Write) || c.write
const always = () => true
const single = (c: ActionCtx) => c.target === 'file' || c.target === 'folder'
const some = (c: ActionCtx) => c.target !== 'blank'
const files = (c: ActionCtx) => c.target === 'file' || (c.target === 'multi' && c.selection.every((o) => !o.is_dir))

interface Def extends Omit<FileAction, 'when'> {
  shape(c: ActionCtx): boolean
}

const openInTab = (c: ActionCtx) => {
  for (const o of c.selection) window.open(hrefFor(appConfig.basePath, joinPath(c.dir, o.name)), '_blank', 'noopener')
}

// The order here is the order of the context menu (spec §8.5).
const DEFS: Def[] = [
  {
    id: 'open', label: 'act.open', shortcut: 'Enter', perm: always, shape: single,
    run: (c) => {
      const o = c.selection[0]
      if (!o) return
      if (c.open) c.open(o)
      else navigate(joinPath(c.dir, o.name)) // a file's address opens the viewer over its folder
    },
  },
  { id: 'openNewTab', label: 'act.openNewTab', icon: 'external', perm: always, shape: single, run: openInTab },
  { id: 'download', label: 'act.download', icon: 'download', perm: always, shape: (c) => c.target === 'file', run: ops.download },
  {
    id: 'packageDownload', label: 'act.packageDownload', icon: 'download',
    perm: (c) => c.packageDownload !== false,
    shape: (c) => c.target === 'folder' || c.target === 'multi',
    run: lazyOps.packageSelection,
  },
  { id: 'copyLink', label: 'act.copyLink', icon: 'link', perm: always, shape: files, run: ops.copyLinks },
  { id: 'copyPath', label: 'act.copyPath', icon: 'link', perm: always, shape: (c) => c.target === 'folder' || (c.target === 'multi' && !files(c)), run: ops.copyPaths },
  { id: 'rename', label: 'act.rename', icon: 'edit', shortcut: 'F2', perm: (c) => c.can(Perm.Rename), shape: single, run: ops.rename },
  { id: 'batchRename', label: 'act.batchRename', icon: 'edit', shortcut: 'F2', perm: (c) => c.can(Perm.Rename), shape: (c) => c.target === 'multi', run: ops.batchRename },
  { id: 'copyTo', label: 'act.copyTo', icon: 'copy', perm: (c) => c.can(Perm.Copy), shape: some, run: (c) => ops.copyMove(c, 'copy') },
  { id: 'moveTo', label: 'act.moveTo', icon: 'move', perm: (c) => c.can(Perm.Move), shape: some, run: (c) => ops.copyMove(c, 'move') },
  { id: 'cut', label: 'act.cut', shortcut: `${MOD}X`, perm: (c) => c.can(Perm.Move), shape: some, run: (c) => ops.toClip(c, 'cut') },
  { id: 'copy', label: 'act.copy', shortcut: `${MOD}C`, perm: (c) => c.can(Perm.Copy), shape: some, run: (c) => ops.toClip(c, 'copy') },
  { id: 'delete', label: 'act.delete', icon: 'delete', shortcut: 'Del', perm: (c) => c.can(Perm.Remove), shape: some, run: ops.remove },
  { id: 'share', label: 'act.share', icon: 'share', perm: (c) => (c.has ?? c.can)(Perm.Share), shape: some, run: lazyOps.shareSelection },
  {
    id: 'decompress', label: 'act.decompress', perm: (c) => (c.has ?? c.can)(Perm.Decompress),
    shape: (c) => c.target === 'file' && c.selection.length === 1 && fileKind(c.selection[0]!) === 'archive', run: ops.decompress,
  },
  { id: 'details', label: 'act.details', icon: 'info', perm: always, shape: single, run: ops.details },
  { id: 'mkdir', label: 'act.mkdir', icon: 'plus', perm: canWrite, shape: (c) => c.target === 'blank', run: ops.mkdir },
  { id: 'newFile', label: 'act.newFile', perm: canWrite, shape: (c) => c.target === 'blank', run: ops.newFile },
  { id: 'upload', label: 'act.upload', icon: 'upload', perm: canWrite, shape: (c) => c.target === 'blank', run: (c) => ops.upload(c, false) },
  { id: 'uploadFolder', label: 'act.uploadFolder', perm: canWrite, shape: (c) => c.target === 'blank', run: (c) => ops.upload(c, true) },
  {
    id: 'offlineDownload', label: 'act.offlineDownload', icon: 'download',
    perm: (c) => (c.has ?? c.can)(Perm.OfflineDownload),
    shape: (c) => c.target === 'blank',
    run: lazyOps.offlineHere,
  },
  {
    id: 'paste', label: 'act.paste', shortcut: `${MOD}V`,
    perm: (c) => !!c.clip && canWrite(c) && c.can(c.clip.mode === 'cut' ? Perm.Move : Perm.Copy),
    shape: (c) => c.target === 'blank', run: ops.paste,
  },
  { id: 'removeEmptyDirs', label: 'act.removeEmptyDirs', icon: 'broom', perm: (c) => c.can(Perm.Remove), shape: (c) => c.target === 'blank', run: ops.removeEmptyDirs },
  { id: 'refresh', label: 'act.refresh', icon: 'refresh', perm: always, shape: (c) => c.target === 'blank', run: (c) => refreshDirs([c.dir]) },
  { id: 'selectAll', label: 'act.selectAll', shortcut: `${MOD}A`, perm: always, shape: (c) => c.target === 'blank', run: () => dispatchSel({ t: 'all' }) },
]

/** Everything that changes files or folders; hits of a search are never offered these. */
const WRITES = new Set<ActionId>([
  'rename', 'batchRename', 'copyTo', 'moveTo', 'cut', 'copy', 'paste', 'delete', 'decompress',
  'mkdir', 'newFile', 'upload', 'uploadFolder', 'offlineDownload', 'removeEmptyDirs',
])

/** Actions hidden over search results (writes plus package download, whose hits span multiple folders). */
const SEARCH_HIDDEN = new Set<ActionId>([...WRITES, 'packageDownload'])

/**
 * What acts in the folder on screen or changes files: greyed while that folder is unknown (not hidden, so the toolbar
 * keeps its layout).
 */
const IN_FOLDER = new Set<ActionId>([...WRITES, 'refresh'])

const ALL: FileAction[] = DEFS.map(({ shape, ...d }) => {
  const perm = (c: ActionCtx) => !(c.readOnly && SEARCH_HIDDEN.has(d.id)) && d.perm(c)
  return { ...d, perm, when: (c) => perm(c) && shape(c) && !(c.pending && IN_FOLDER.has(d.id)) }
})

export const actionById = (id: ActionId): FileAction => ALL.find((a) => a.id === id)!

/** The actions that apply to this selection and these permissions, in menu order. */
export const actionsFor = (c: ActionCtx): FileAction[] => ALL.filter((a) => a.when(c))

/** Runs an action if it is allowed in this context; anything else is ignored (a shortcut with nothing to act on). */
export async function runAction(id: ActionId, c: ActionCtx): Promise<void> {
  const a = actionById(id)
  if (!a.when(c)) return
  await a.run(c)
}
