import { t } from '~/i18n'
import { toast } from '~/ui/Toast'
import type { ActionCtx } from './actions'

/** Loads a lazy feature chunk on demand; reports failures via toast without caching them. */
export async function loadChunk<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load()
  } catch {
    toast.error(t('app.chunk_failed'))
    return null
  }
}

export async function offlineHere(c: ActionCtx): Promise<void> {
  const m = await loadChunk(() => import('~/pages/transfer/NewDownloadDialog'))
  if (m) await m.newDownloadDialog({ dir: c.dir })
}

export async function packageSelection(c: ActionCtx): Promise<void> {
  const m = await loadChunk(() => import('~/pages/files/package/PackageDialog'))
  if (m) await m.packageDownload({ dir: c.dir, objs: c.selection, source: m.fileSpaceSource() })
}

export async function shareSelection(c: ActionCtx): Promise<void> {
  const m = await loadChunk(() => import('~/pages/files/dialogs/ShareDialog'))
  if (m) await m.shareDialog({ dir: c.dir, objs: c.selection })
}
