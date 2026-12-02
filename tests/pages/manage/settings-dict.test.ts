import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { setLocale } from '~/i18n'
import { ensureManageDict } from '~/pages/manage/i18n'
import {
  ensureSettingDict,
  settingExtraNote,
  settingHelp,
  settingLabel,
  settingOptionLabel,
} from '~/pages/manage/settings/dict'
import { enSettingHelps, enSettingOpts, enSettings } from '~/pages/manage/settings/dict/en'
import { ALL_SETTING_KEYS, zhSettingHelps, zhSettingOpts, zhSettings } from '~/pages/manage/settings/dict/zh-CN'

afterEach(async () => {
  await setLocale('zh-CN')
})

describe('118-key settings dictionaries (§19)', () => {
  it('contains exactly 118 unique setting keys with identical zh-CN and en key sets', () => {
    expect(ALL_SETTING_KEYS).toHaveLength(118)
    expect(new Set(ALL_SETTING_KEYS).size).toBe(118)
    expect(Object.keys(enSettings).sort()).toEqual(Object.keys(zhSettings).sort())
    expect(Object.keys(enSettingOpts).sort()).toEqual(Object.keys(zhSettingOpts).sort())
    expect(Object.keys(enSettingHelps).sort()).toEqual(Object.keys(zhSettingHelps).sort())
    expect(Object.keys(zhSettingHelps)).toHaveLength(9)
  })

  it('provides non-empty localized display names distinct from raw keys for all 118 keys in both locales', async () => {
    for (const l of ['zh-CN', 'en'] as const) {
      await ensureSettingDict(l)
      await setLocale(l)
      for (const key of ALL_SETTING_KEYS) {
        const label = settingLabel(key)
        expect(label.trim().length, `${l} ${key}`).toBeGreaterThan(0)
        expect(label, `${l} ${key} should not equal raw key`).not.toBe(key)
      }
    }
  })

  it('aligns English labels with upstream v4.2.10 and fills the two upstream gaps', async () => {
    await ensureSettingDict('en')
    await setLocale('en')
    expect(settingLabel('storage_details_timeout_seconds')).toBe('Storage details timeout (seconds)')
    expect(settingLabel('non_efs_zip_encoding')).toBe('Alternative encoding for ZIP Files')
    expect(settingLabel('webauthn_login_enabled')).toBe('WebAuthn login enabled')
    expect(settingLabel('offline_download_task_threads_num')).toBe('Offline download task threads num')
    expect(settingLabel('robots_txt')).toBe('Robots txt')
    expect(settingOptionLabel('sso_login_platform', 'Feishu')).toBe('Feishu')
    expect(settingOptionLabel('sso_login_platform', 'Github')).toBe('GitHub')
    expect(settingOptionLabel('sso_login_platform', 'OIDC')).toBe('OIDC')
    expect(settingOptionLabel('pagination_type', 'auto_load_more')).toBe('Auto load more')
    expect(settingOptionLabel('search_index', 'database_non_full_text')).toBe('Database non full text')
  })

  it('resolves Chinese labels and select options cleanly and falls back for unknown keys/options', async () => {
    await ensureSettingDict('zh-CN')
    await setLocale('zh-CN')
    expect(settingLabel('site_title')).toBe('站点标题')
    expect(settingLabel('robots_txt')).toBe('robots.txt 内容')
    expect(settingLabel('storage_details_timeout_seconds')).toBe('存储空间查询超时（秒）')
    expect(settingLabel('offline_download_task_threads_num')).toBe('离线下载并发数')
    expect(settingLabel('unknown_future_setting')).toBe('unknown_future_setting')

    expect(settingOptionLabel('pagination_type', 'all')).not.toBe('all')
    expect(settingOptionLabel('pagination_type', 'pagination')).not.toBe('pagination')
    expect(settingOptionLabel('search_index', 'none')).not.toBe('none')
    expect(settingOptionLabel('search_index', 'database')).not.toBe('database')
    expect(settingOptionLabel('sso_login_platform', 'Feishu')).toBe('飞书')
    expect(settingOptionLabel('sso_login_platform', 'Dingtalk')).toBe('钉钉')
    expect(settingOptionLabel('sso_login_platform', 'UnknownVendor')).toBe('UnknownVendor')
  })

  it('returns compatibility notes only for the four legacy unused keys', async () => {
    await ensureManageDict('zh-CN')
    await setLocale('zh-CN')
    for (const k of ['main_color', 'home_container', 'settings_layout', 'share_summary_content']) {
      expect(settingExtraNote(k)).toContain('本前端不使用此项')
    }
    expect(settingExtraNote('site_title')).toBe('')

    await ensureManageDict('en')
    await setLocale('en')
    expect(settingExtraNote('main_color').length).toBeGreaterThan(0)
    expect(settingExtraNote('main_color')).not.toContain('settings.unused_note')
    expect(settingExtraNote('site_title')).toBe('')
  })

  it('localizes help text for all 9 exposed settings across zh-CN and en and falls back for unknown keys', async () => {
    const helpKeys = [
      'ignore_system_files',
      'seed_site_url',
      'seed_default_matrix',
      'seed_cas_direct_access',
      'seed_auto_generate_policy',
      'seed_default_trackers',
      'ignore_paths',
      'max_index_depth',
      'multipart_chunk_size',
    ] as const

    await ensureSettingDict('zh-CN')
    await setLocale('zh-CN')
    const zhValues: Record<string, string> = {}
    for (const k of helpKeys) {
      const h = settingHelp(k, 'fallback')
      expect(h.trim().length, `zh-CN ${k}`).toBeGreaterThan(0)
      expect(h, `zh-CN ${k} should not use fallback`).not.toBe('fallback')
      zhValues[k] = h
    }
    expect(settingHelp('ignore_paths', 'one path per line')).toBe('每行一个路径')
    expect(settingHelp('unknown_setting', 'server fallback')).toBe('server fallback')
    expect(settingHelp('unknown_setting')).toBe('')

    await ensureSettingDict('en')
    await setLocale('en')
    for (const k of helpKeys) {
      const h = settingHelp(k, 'fallback')
      expect(h.trim().length, `en ${k}`).toBeGreaterThan(0)
      expect(h, `en ${k} should differ from zh-CN`).not.toBe(zhValues[k])
    }
    expect(settingHelp('ignore_paths')).toBe('one path per line')
    expect(settingHelp('max_index_depth')).toBe('max depth of index')
    expect(settingHelp('ignore_system_files')).toContain('.DS_Store, desktop.ini, Thumbs.db')
    expect(settingHelp('multipart_chunk_size')).toContain('buffers up to 8 chunks')
    expect(settingHelp('unknown_setting', 'server fallback')).toBe('server fallback')
  })

  it('never statically value-imports zh-CN.ts or en.ts from dict/index.ts', () => {
    const src = readFileSync(resolve('src/pages/manage/settings/dict/index.ts'), 'utf8')
    expect(src).not.toMatch(/^\s*import\s+(?!type\b)[^\n;]*['"]\.\/(zh-CN|en)['"]/m)
  })
})
