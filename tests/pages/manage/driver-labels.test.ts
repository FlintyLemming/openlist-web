import { afterEach, describe, expect, it } from 'vitest'
import { setLocale } from '~/i18n'
import {
  driverDisplayName,
  driverFieldHelp,
  driverFieldLabel,
  driverOptionLabel,
  driversDict,
  ensureDriversDict,
  humanizeField,
  loadDriversDict,
  parseDriverAlert,
} from '~/pages/manage/storages/driverLabels'

afterEach(async () => {
  await setLocale('zh-CN')
})

describe('driverLabels', () => {
  it('humanizeField turns snake_case into Sentence case', () => {
    expect(humanizeField('root_folder_path')).toBe('Root folder path')
    expect(humanizeField('client_id')).toBe('Client id')
    expect(humanizeField('')).toBe('')
  })

  it('loadDriversDict dynamically loads and caches zh-CN and en driver dictionaries separately', async () => {
    const en1 = await loadDriversDict('en')
    const en2 = await loadDriversDict('en')
    const zh1 = await loadDriversDict('zh-CN')
    const zh2 = await loadDriversDict('zh-CN')
    expect(en1).toBe(en2)
    expect(zh1).toBe(zh2)
    expect(zh1).not.toBe(en1)

    // Display names (en vs zh-CN + unknown fallback)
    expect(driverDisplayName(en1, 'Local')).toBe('Local')
    expect(driverDisplayName(zh1, 'Local')).toBe('本地存储')
    expect(driverDisplayName(en1, 'Mega_nz')).toBe('Mega nz')
    expect(driverDisplayName(zh1, 'Mega_nz')).toBe('MEGA')
    expect(driverDisplayName(en1, 'AliyundriveOpen')).toBe('AliyundriveOpen')
    expect(driverDisplayName(zh1, 'AliyundriveOpen')).toBe('阿里云盘 Open')
    expect(driverDisplayName(en1, 'unknown_custom_driver')).toBe('Unknown custom driver')
    expect(driverDisplayName(zh1, 'unknown_custom_driver')).toBe('Unknown custom driver')

    // Field labels (en vs zh-CN + fallbacks)
    expect(driverFieldLabel(en1, 'Local', 'root_folder_path')).toBe('Root folder path')
    expect(driverFieldLabel(zh1, 'Local', 'root_folder_path')).toBe('根文件夹路径')
    expect(driverFieldLabel(en1, 'Local', 'unknown_field_name')).toBe('Unknown field name')
    expect(driverFieldLabel(zh1, 'UnknownDriver', 'some_secret_key')).toBe('Some secret key')
    expect(driverFieldLabel(null, 'Local', 'client_id')).toBe('Client id')

    // Field helps (en vs zh-CN + fallbacks)
    expect(driverFieldHelp(en1, 'Local', 'thumbnail', 'fallback help')).toBe('enable thumbnail')
    expect(driverFieldHelp(zh1, 'Local', 'thumbnail', 'fallback help')).toBe('启用缩略图生成')
    expect(driverFieldHelp(en1, 'Local', 'root_folder_path', 'backend help')).toBe('backend help')
    expect(driverFieldHelp(zh1, 'Local', 'root_folder_path', 'backend help')).toBe('backend help')
    expect(driverFieldHelp(null, 'Local', 'thumbnail', 'backend help')).toBe('backend help')

    // Option labels (en vs zh-CN + fallbacks)
    expect(driverOptionLabel(en1, 'Alias', 'put_conflict_policy', 'all')).toBe('Put into all conflict paths')
    expect(driverOptionLabel(zh1, 'Alias', 'put_conflict_policy', 'all')).toBe('写入所有冲突路径')
    expect(driverOptionLabel(zh1, 'UnknownDriver', 'mode', 'fast_sync')).toBe('Fast sync')

    // OnedriveAPP SharePoint fields (en vs zh-CN)
    expect(driverFieldLabel(en1, 'OnedriveAPP', 'is_sharepoint')).toBe('Is sharepoint')
    expect(driverFieldLabel(zh1, 'OnedriveAPP', 'is_sharepoint')).toBe('是否为 SharePoint')
    expect(driverFieldHelp(en1, 'OnedriveAPP', 'is_sharepoint', '')).toContain('SharePoint')
    expect(driverFieldHelp(zh1, 'OnedriveAPP', 'is_sharepoint', '')).toContain('SharePoint')
    expect(driverFieldHelp(zh1, 'OnedriveAPP', 'is_sharepoint', '')).toContain('文档库')
    expect(driverFieldLabel(en1, 'OnedriveAPP', 'site_id')).toBe('Site id')
    expect(driverFieldLabel(zh1, 'OnedriveAPP', 'site_id')).toBe('站点 ID')
    expect(driverFieldHelp(en1, 'OnedriveAPP', 'site_id', '')).toContain('siteGuid')
    expect(driverFieldHelp(zh1, 'OnedriveAPP', 'site_id', '')).toContain('站点')
  })

  it('driversDict reactively tracks setLocale after ensureDriversDict', async () => {
    await setLocale('zh-CN')
    await ensureDriversDict()
    expect(driverDisplayName(driversDict(), 'Local')).toBe('本地存储')
    expect(driverFieldLabel(driversDict(), 'Local', 'root_folder_path')).toBe('根文件夹路径')

    await setLocale('en')
    expect(driverDisplayName(driversDict(), 'Local')).toBe('Local')
    expect(driverFieldLabel(driversDict(), 'Local', 'root_folder_path')).toBe('Root folder path')

    await setLocale('zh-CN')
    expect(driverDisplayName(driversDict(), 'Local')).toBe('本地存储')
  })

  it('parseDriverAlert prefers localized dictAlert over raw backend tail, and handles bare levels and plain text', async () => {
    const enDict = await loadDriversDict('en')
    const zhDict = await loadDriversDict('zh-CN')

    expect(parseDriverAlert(enDict, 'Local', '')).toBeNull()
    expect(parseDriverAlert(enDict, 'Local', '   ')).toBeNull()

    // When dict has an alert entry, level|tail prefers localized dictAlert over raw backend tail
    const aliZh = parseDriverAlert(zhDict, 'Aliyundrive', 'warning|raw backend english text')
    expect(aliZh).not.toBeNull()
    expect(aliZh?.level).toBe('warning')
    expect(aliZh?.message).toContain('阿里云盘 Open')
    expect(aliZh?.message).not.toContain('raw backend english text')

    const aliEn = parseDriverAlert(enDict, 'Aliyundrive', 'warning|raw backend english text')
    expect(aliEn).not.toBeNull()
    expect(aliEn?.level).toBe('warning')
    expect(aliEn?.message).toContain('AliyundriveOpen')
    expect(aliEn?.message).not.toContain('raw backend english text')

    // Falls back to backend tail when dict has no alert for the driver or dict is null
    expect(parseDriverAlert(zhDict, 'Local', 'warning|custom msg')).toEqual({
      level: 'warning',
      message: 'custom msg',
    })
    expect(parseDriverAlert(null, 'Aliyundrive', 'warning|backend fallback')).toEqual({
      level: 'warning',
      message: 'backend fallback',
    })

    // Bare alert level looks up localized dictAlert
    const bareZh = parseDriverAlert(zhDict, 'Aliyundrive', 'warning')
    expect(bareZh?.level).toBe('warning')
    expect(bareZh?.message).toContain('阿里云盘 Open')

    const bareEn = parseDriverAlert(enDict, 'Aliyundrive', 'warning')
    expect(bareEn?.level).toBe('warning')
    expect(bareEn?.message).toContain('AliyundriveOpen')

    expect(parseDriverAlert(enDict, 'Local', 'info')).toBeNull()
    expect(parseDriverAlert(null, 'Aliyundrive', 'danger')).toBeNull()
    expect(parseDriverAlert({ config: { Custom: { alert: '' } } }, 'Custom', 'success')).toBeNull()

    expect(parseDriverAlert(enDict, 'Local', 'Read-only experimental driver')).toEqual({
      level: 'info',
      message: 'Read-only experimental driver',
    })
  })
})
