import type { ArchiveKey } from './dict'

export const enArchive: Record<ArchiveKey, string> = {
  'archive.preview': 'Preview archive',
  'archive.preview_hint': 'Load and browse archive contents on demand',
  'archive.root': 'Root',
  'archive.up': 'Up',
  'archive.filter': 'Filter current folder…',
  'archive.password': 'Archive password',
  'archive.password_title': 'This archive is encrypted',
  'archive.password_label': 'Archive password',
  'archive.password_wrong': 'Incorrect password, please try again',
  'archive.password_submit': 'Unlock',
  'archive.password_change': 'Set or change archive password',
  'archive.comment': 'Archive comment',
  'archive.empty': 'This folder is empty',
  'archive.no_match': 'No matching items',
  'archive.count': '{n|1 item|{n} items}',
  'archive.load_failed': 'Could not read archive contents',
  'archive.extract': 'Extract to…',
  'archive.no_seek': 'Archive media streams do not support seeking',
}
