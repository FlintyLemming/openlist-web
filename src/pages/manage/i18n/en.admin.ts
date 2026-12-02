import type { zhManageAdmin } from './zh-CN.admin'

export const enManageAdmin: Record<keyof typeof zhManageAdmin, string> = {
  'mg.admin_only': 'Administrators only',
  'mg.confirm_delete': 'Confirm delete',
  'mg.reset_defaults': 'Reset to defaults',
  'mg.yes': 'Yes',
  'mg.no': 'No',
  'mg.none': 'None',
  'storages.mount_path': 'Mount path',
  'storages.driver': 'Driver',
  'storages.order': 'Order',
  'storages.modified': 'Modified',
  'storages.status_work': 'Active',
  'storages.status_error': 'Error',
  'storages.load_all': 'Reload all',
  'storages.load_all_ok': 'Reloaded all storages',
  'storages.enabled_ok': 'Storage enabled',
  'storages.disabled_ok': 'Storage disabled',
  'storages.deleted_ok': 'Storage deleted',
  'storages.delete_confirm': 'Delete storage "{path}"?',
  'storages.empty': 'No storages yet',
}
