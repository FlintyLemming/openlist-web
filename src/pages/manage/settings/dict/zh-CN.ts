import { zhSettingsPart1 } from './zh-CN.part1'
import { zhSettingsPart2 } from './zh-CN.part2'

export const zhSettings = {
  ...zhSettingsPart1,
  ...zhSettingsPart2,
} as const

export const zhSettingOpts = {
  'pagination_type.all': '全部',
  'pagination_type.pagination': '分页',
  'pagination_type.load_more': '加载更多',
  'pagination_type.auto_load_more': '自动加载更多',
  'home_container.max_980px': '最大 980px',
  'home_container.hope_container': '自适应容器（Hope）',
  'settings_layout.list': '列表',
  'settings_layout.responsive': '响应式',
  'seed_default_format.oss': 'OSS',
  'seed_default_format.torrent': 'Torrent',
  'seed_default_format.cas': 'CAS',
  'seed_auto_generate_policy.off': '关闭',
  'seed_auto_generate_policy.on': '开启',
  'search_index.database': '数据库（全文）',
  'search_index.database_non_full_text': '数据库（非全文）',
  'search_index.bleve': 'Bleve',
  'search_index.meilisearch': 'Meilisearch',
  'search_index.none': '无（不启用）',
  'sso_login_platform.Casdoor': 'Casdoor',
  'sso_login_platform.Github': 'GitHub',
  'sso_login_platform.Microsoft': 'Microsoft',
  'sso_login_platform.Google': 'Google',
  'sso_login_platform.Dingtalk': '钉钉',
  'sso_login_platform.Feishu': '飞书',
  'sso_login_platform.OIDC': 'OIDC',
} as const

export const ALL_SETTING_KEYS = Object.keys(zhSettings) as (keyof typeof zhSettings)[]
