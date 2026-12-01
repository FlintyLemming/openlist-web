import { fsCopy, fsDecompress, fsGet, fsList, fsMkdir, fsMove, fsPutText, fsRemove, fsRemoveEmptyDirs, fsRename } from '~/api/fs'
import type { Resp } from '~/api/http'
import type { Obj } from '~/api/types'
import { appConfig } from '~/config'
import { t } from '~/i18n'
import { copyText } from '~/lib/copytext'
import { directUrl } from '~/lib/links'
import { basename, joinPath } from '~/lib/path'
import { caseOnly, isValidName, orderRenames, tempName } from '~/lib/rename'
import { clearClip, setClip } from '~/state/clipboard'
import { dir, storedPasswordFor } from '~/state/files'
import { prefs } from '~/state/prefs'
import { account, me, Perm } from '~/state/session'
import { selectOnOpen } from '~/state/selection'
import { uploadQueue } from '~/state/uploads'
import { confirmDialog, promptDialog } from '~/ui/Dialog'
import { toast } from '~/ui/Toast'
import type { ActionCtx } from './actions'
import { batchRenameDialog } from './dialogs/BatchRenameDialog'
import { copyMoveDialog } from './dialogs/CopyMoveDialog'
import { decompressDialog } from './dialogs/DecompressDialog'
import { deleteDialog } from './dialogs/DeleteDialog'
import { detailsDialog } from './dialogs/DetailsDialog'
import { pasteDialog } from './dialogs/PasteDialog'
import { afterTasks, afterTasksUnder, failed, noteTasks, refreshDirs } from './ops'
import { pickFiles } from './upload/pick'

const namesIn = (c: ActionCtx) => c.selection.map((o) => o.name)
/** Paths of the selected folders in `folder`: what goes stale when they are renamed, moved, deleted or overwritten. */
const foldersIn = (c: ActionCtx, folder = c.dir) => c.selection.filter((o) => o.is_dir).map((o) => joinPath(folder, o.name))
/** Names already in the folder on screen (including ones hidden by `hide_files`). */
const existingIn = (c: ActionCtx): string[] => (dir.data()?.path === c.dir ? dir.data()!.allObjs.map((o) => o.name) : [])

/** Link for the browser to download `o` from `folder`; carries the object's `sign` when the site signs links. */
export const linkOf = (folder: string, o: Pick<Obj, 'name' | 'sign'>, sign = o.sign) =>
  directUrl({ apiBase: appConfig.apiBase, userBasePath: me()?.base_path ?? '/' }, joinPath(folder, o.name), sign)

async function askName(c: ActionCtx, title: string, initial = '', selectBase = false): Promise<string | null> {
  const taken = new Set(existingIn(c))
  const v = await promptDialog({
    title,
    label: t('ops.name'),
    initial,
    selectBase,
    validate: (x) => (!isValidName(x) ? t('ops.invalid_name') : x.trim() !== initial && taken.has(x.trim()) ? t('ops.exists') : null),
  })
  return v === null || v.trim() === initial ? null : v.trim()
}

export async function mkdir(c: ActionCtx): Promise<void> {
  const name = await askName(c, t('act.mkdir'))
  if (name === null || failed(await fsMkdir(joinPath(c.dir, name)))) return
  selectOnOpen(c.dir, name)
  await refreshDirs([c.dir])
}

/** Picks files (or one folder, keeping its structure) and queues them for the folder on screen. */
export async function upload(c: ActionCtx, folder: boolean): Promise<void> {
  const files = await pickFiles(folder)
  if (files.length) uploadQueue.enqueue(files, c.dir, { overwrite: prefs.uploadOverwrite, asTask: prefs.uploadAsTask })
}

/** Creates an empty file and opens it in the viewer's editor (spec §8.8). */
export async function newFile(c: ActionCtx): Promise<void> {
  const name = await askName(c, t('act.newFile'))
  if (name === null) return
  if (failed(await fsPutText(joinPath(c.dir, name), '', { overwrite: false, password: storedPasswordFor(c.dir) }))) return
  selectOnOpen(c.dir, name) // the cursor is on it once the editor closes
  await refreshDirs([c.dir])
  c.open?.({ name, size: 0, is_dir: false, modified: '', created: '', sign: '', thumb: '', type: 0 }, { edit: true, dir: c.dir })
}

/**
 * Renames `from` in `folder` to `to`; the server refuses a taken name (overwrite stays off on every step). A change of
 * letter case only goes through a temporary name that none of `taken` has: storage that ignores case finds `to` as the
 * file itself and refuses it. When the second step is refused the file is renamed back; when that fails too, `stray`
 * is the name it was left with, and the message says so.
 */
async function renameOne(folder: string, from: string, to: string, taken: Iterable<string>): Promise<Resp<null> & { stray?: string }> {
  if (!caseOnly(from, to)) return fsRename(joinPath(folder, from), to)
  const tmp = tempName(from, taken)
  const first = await fsRename(joinPath(folder, from), tmp)
  if (first.code !== 200) return first
  const second = await fsRename(joinPath(folder, tmp), to)
  if (second.code === 200 || (await fsRename(joinPath(folder, tmp), from)).code === 200) return second
  return { ...second, message: t('ops.rename_left_as', { msg: second.message || t('ops.failed'), name: tmp }), stray: tmp }
}

export async function rename(c: ActionCtx): Promise<void> {
  const o = c.selection[0]
  if (!o) return
  const name = await askName(c, t('act.rename'), o.name, !o.is_dir)
  if (name === null) return
  const r = await renameOne(c.dir, o.name, name, [...existingIn(c), o.name, name])
  if (!failed(r)) selectOnOpen(c.dir, name)
  else if (!r.stray) return
  await refreshDirs([c.dir], { gone: foldersIn(c) })
}

/**
 * Every name in the folder, straight from the storage: all pages (pagination and load-more show only some) and past the
 * server's cache. Refreshing needs write access to the folder; without it the server's listing is used as it is.
 */
async function allNames(c: ActionCtx): Promise<string[] | { error: string }> {
  const r = await fsList({ path: c.dir, password: storedPasswordFor(c.dir), page: 1, perPage: 0, refresh: c.write || c.can(Perm.Write) })
  return r.code === 200 ? (r.data.content ?? []).map((o) => o.name) : { error: r.message || t('ops.failed') }
}

/**
 * The backend's batch rename silently replaces a file that already has a new name, so each pair is renamed on its own
 * (the server refuses a taken name), in an order where no pair lands on a name another one still holds. The first
 * refusal stops the run and says how far it got.
 */
export async function batchRename(c: ActionCtx): Promise<void> {
  const listed = allNames(c)
  const pairs = await batchRenameDialog({ names: namesIn(c), existing: listed })
  if (!pairs) return
  const order = orderRenames(pairs)
  if (!order) return void toast.error(t('ops.rename_cycle')) // the dialog blocks these
  // Names a temporary one must avoid: the folder's full listing (in: the dialog runs only once it is) and the batch's.
  const found = await listed
  const taken = [...(Array.isArray(found) ? found : []), ...pairs.flatMap((p) => [p.from, p.to])]
  let done = 0
  let stray = false
  for (const p of order) {
    const r = await renameOne(c.dir, p.from, p.to, taken)
    if (r.code !== 200) {
      const msg = r.message || t('ops.failed')
      toast.error(done ? t('ops.rename_stopped', { n: done, total: order.length, msg }) : msg)
      stray = !!r.stray
      break
    }
    done++
  }
  if (done || stray) await refreshDirs([c.dir], { gone: foldersIn(c) })
}

export async function copyMove(c: ActionCtx, mode: 'copy' | 'move'): Promise<void> {
  const pick = await copyMoveDialog({ mode, initial: c.dir })
  if (!pick) return
  if (pick.dst === c.dir) return void toast.info(t('ops.same_folder'))
  const o = { srcDir: c.dir, dstDir: pick.dst, names: namesIn(c) }
  const r = mode === 'copy' ? await fsCopy({ ...o, conflict: pick.conflict }) : await fsMove({ ...o, conflict: pick.conflict === 'merge' ? 'skip' : pick.conflict })
  if (failed(r)) return
  const ids = noteTasks(r, '/@transfer/copy')
  const gone = [...(mode === 'move' ? foldersIn(c) : []), ...foldersIn(c, pick.dst)]
  // Folders that left, and same-named folders at the target that may have been replaced or merged into.
  await refreshDirs([c.dir, pick.dst], { gone })
  if (ids.length) {
    const after = mode === 'move' ? [c.dir, pick.dst] : [pick.dst]
    void afterTasks(mode, ids).then((same) => same && afterTasksUnder(mode, pick.dst)).then((same) => (same ? refreshDirs(after, { gone }) : undefined))
  }
}

export function toClip(c: ActionCtx, mode: 'copy' | 'cut'): void {
  setClip({ mode, dir: c.dir, names: namesIn(c) })
  toast.info(t(mode === 'copy' ? 'ops.clip_copy' : 'ops.clip_cut', { n: c.selection.length }))
}

export async function paste(c: ActionCtx): Promise<void> {
  const clip = c.clip
  if (!clip) return
  if (clip.dir === c.dir) return void toast.info(t('ops.same_folder'))
  const conflict = await pasteDialog({ mode: clip.mode, count: clip.names.length })
  if (!conflict) return
  const o = { srcDir: clip.dir, dstDir: c.dir, names: clip.names, conflict }
  const r = clip.mode === 'copy' ? await fsCopy(o) : await fsMove(o)
  if (failed(r)) return
  const ids = noteTasks(r, '/@transfer/copy')
  if (clip.mode === 'cut') clearClip()
  const under = (d: string) => clip.names.map((n) => joinPath(d, n))
  const gone = [...(clip.mode === 'cut' ? under(clip.dir) : []), ...under(c.dir)]
  await refreshDirs([clip.dir, c.dir], { gone })
  if (ids.length) {
    const type = clip.mode === 'cut' ? 'move' : 'copy'
    const after = type === 'move' ? [clip.dir, c.dir] : [c.dir]
    void afterTasks(type, ids).then((same) => same && afterTasksUnder(type, c.dir)).then((same) => (same ? refreshDirs(after, { gone }) : undefined))
  }
}

export async function remove(c: ActionCtx): Promise<void> {
  const names = namesIn(c)
  if (!(await deleteDialog(names)) || failed(await fsRemove(c.dir, names))) return
  // A cut waiting to be pasted must not point at what is gone.
  const clip = c.clip
  if (clip && clip.dir === c.dir && clip.names.some((n) => names.includes(n))) clearClip()
  await refreshDirs([c.dir], { gone: foldersIn(c) })
}

export async function removeEmptyDirs(c: ActionCtx): Promise<void> {
  const ok = await confirmDialog({ title: t('act.removeEmptyDirs'), message: t('ops.rm_empty_msg', { dir: c.dir }), danger: true, okText: t('act.delete') })
  if (!ok || failed(await fsRemoveEmptyDirs(c.dir))) return
  await refreshDirs([c.dir], { deepTree: true })
}

export async function decompress(c: ActionCtx): Promise<void> {
  const o = c.selection[0]
  if (!o) return
  const pick = await decompressDialog({ name: o.name, dir: c.dir })
  if (!pick) return
  const r = await fsDecompress({ srcDir: c.dir, dstDir: pick.dst, names: [o.name], archivePass: pick.pass, putIntoNewDir: pick.newDir, overwrite: pick.overwrite })
  if (failed(r)) return
  const tasks = noteTasks(r, '/@transfer/decompress')
  // The archive is unpacked in the background (OpenList always answers with a task): refresh once it finishes and
  // again once the decompress_upload tasks it spawned into `pick.dst` have all landed.
  if (tasks.length) {
    const who = account()
    void afterTasks('decompress', tasks).then(async (same) => {
      if (!same || account() !== who) return
      await refreshDirs([pick.dst])
      if (account() !== who) return
      if (await afterTasksUnder('decompress_upload', pick.dst)) await refreshDirs([pick.dst], { deepTree: true })
    })
  } else await refreshDirs([pick.dst])
}

export async function details(c: ActionCtx): Promise<void> {
  const o = c.selection[0]
  if (o) await detailsDialog({ dir: c.dir, name: o.name, linkOf: (sign) => linkOf(c.dir, o, sign) })
}

/**
 * The selected files with the sign their links need. Search hits come without one: it is asked from /fs/get (with the
 * folder's password), as the viewer and 详细信息 do. null (after saying why) when a look-up fails: an unsigned link
 * would only answer 401 where the site signs links.
 */
async function signedFiles(c: ActionCtx): Promise<Obj[] | null> {
  const files = c.selection.filter((o) => !o.is_dir)
  if (!c.readOnly) return files
  const rs = await Promise.all(files.map((o) => fsGet(joinPath(c.dir, o.name), storedPasswordFor(joinPath(c.dir, o.name)))))
  const bad = rs.find((r) => r.code !== 200)
  if (bad && failed(bad)) return null
  return files.map((o, i) => ({ ...o, sign: rs[i]!.data.sign }))
}

/** One link per file, one line each; folders have none. */
export async function copyLinks(c: ActionCtx): Promise<void> {
  const files = await signedFiles(c)
  if (files) await copyLines(files.map((o) => linkOf(c.dir, o)))
}

export async function copyPaths(c: ActionCtx): Promise<void> {
  await copyLines(c.selection.map((o) => joinPath(c.dir, o.name)))
}

export async function copyLines(lines: string[]): Promise<void> {
  if (await copyText(lines.join('\n'))) toast.success(t('ops.link_copied'))
  else toast.error(t('ops.copy_failed'))
}

export async function download(c: ActionCtx): Promise<void> {
  for (const o of (await signedFiles(c)) ?? []) saveLink(linkOf(c.dir, o), basename(o.name))
}

/** Lets the browser download `href` as `name`. */
export function saveLink(href: string, name: string): void {
  const a = document.createElement('a')
  a.href = href
  a.download = name
  a.rel = 'noopener'
  document.body.append(a)
  a.click()
  a.remove()
}
