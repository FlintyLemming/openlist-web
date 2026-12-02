import { describe, expect, it } from 'vitest'
import {
  driverDisplayName,
  driverFieldHelp,
  driverFieldLabel,
  driverOptionLabel,
  humanizeField,
  loadDriversDict,
  parseDriverAlert,
} from '~/pages/manage/storages/driverLabels'

describe('driverLabels', () => {
  it('humanizeField turns snake_case into Sentence case', () => {
    expect(humanizeField('root_folder_path')).toBe('Root folder path')
    expect(humanizeField('client_id')).toBe('Client id')
    expect(humanizeField('')).toBe('')
  })

  it('loadDriversDict dynamically loads and caches ported drivers-en.json', async () => {
    const d1 = await loadDriversDict()
    const d2 = await loadDriversDict()
    expect(d1).toBe(d2)

    expect(driverDisplayName(d1, 'Local')).toBe('Local')
    expect(driverDisplayName(d1, 'Mega_nz')).toBe('Mega nz')
    expect(driverDisplayName(d1, 'unknown_custom_driver')).toBe('Unknown custom driver')

    expect(driverFieldLabel(d1, 'Local', 'root_folder_path')).toBe('Root folder path')
    expect(driverFieldLabel(d1, 'Local', 'unknown_field_name')).toBe('Unknown field name')
    expect(driverFieldLabel(d1, 'UnknownDriver', 'some_secret_key')).toBe('Some secret key')
    expect(driverFieldLabel(null, 'Local', 'client_id')).toBe('Client id')

    expect(driverFieldHelp(d1, 'Local', 'thumbnail', 'fallback help')).toBe('enable thumbnail')
    expect(driverFieldHelp(d1, 'Local', 'root_folder_path', 'backend help')).toBe('backend help')
    expect(driverFieldHelp(null, 'Local', 'thumbnail', 'backend help')).toBe('backend help')

    expect(driverOptionLabel(d1, 'Alias', 'put_conflict_policy', 'all')).toBe('Put into all conflict paths')
    expect(driverOptionLabel(d1, 'UnknownDriver', 'mode', 'fast_sync')).toBe('Fast sync')
  })

  it('parseDriverAlert handles empty, level|msg, bare level with dict lookup, and plain text', async () => {
    const dict = await loadDriversDict()

    expect(parseDriverAlert(dict, 'Local', '')).toBeNull()
    expect(parseDriverAlert(dict, 'Local', '   ')).toBeNull()

    expect(parseDriverAlert(dict, 'Local', 'warning|custom msg')).toEqual({
      level: 'warning',
      message: 'custom msg',
    })

    const aliAlert = parseDriverAlert(dict, 'Aliyundrive', 'warning')
    expect(aliAlert).not.toBeNull()
    expect(aliAlert?.level).toBe('warning')
    expect(aliAlert?.message).toContain('AliyundriveOpen')

    expect(parseDriverAlert(dict, 'Local', 'info')).toBeNull()
    expect(parseDriverAlert(null, 'Aliyundrive', 'danger')).toBeNull()
    expect(parseDriverAlert({ config: { Custom: { alert: '' } } }, 'Custom', 'success')).toBeNull()

    expect(parseDriverAlert(dict, 'Local', 'Read-only experimental driver')).toEqual({
      level: 'info',
      message: 'Read-only experimental driver',
    })
  })
})
