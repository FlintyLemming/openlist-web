import type { zhSettingOpts, zhSettings } from './zh-CN'
import { enSettingsPart1 } from './en.part1'
import { enSettingsPart2 } from './en.part2'

export const enSettings: Record<keyof typeof zhSettings, string> = {
  ...enSettingsPart1,
  ...enSettingsPart2,
}

export const enSettingOpts: Record<keyof typeof zhSettingOpts, string> = {
  'pagination_type.all': 'All',
  'pagination_type.pagination': 'Pagination',
  'pagination_type.load_more': 'Load more',
  'pagination_type.auto_load_more': 'Auto load more',
  'home_container.max_980px': 'Max 980px',
  'home_container.hope_container': 'Hope container',
  'settings_layout.list': 'List',
  'settings_layout.responsive': 'Responsive',
  'seed_default_format.oss': 'OSS',
  'seed_default_format.torrent': 'Torrent',
  'seed_default_format.cas': 'CAS',
  'seed_auto_generate_policy.off': 'Off',
  'seed_auto_generate_policy.on': 'On',
  'search_index.database': 'Database',
  'search_index.database_non_full_text': 'Database non full text',
  'search_index.bleve': 'Bleve',
  'search_index.meilisearch': 'Meilisearch',
  'search_index.none': 'None',
  'sso_login_platform.Casdoor': 'Casdoor',
  'sso_login_platform.Github': 'Github',
  'sso_login_platform.Microsoft': 'Microsoft',
  'sso_login_platform.Google': 'Google',
  'sso_login_platform.Dingtalk': 'Dingtalk',
  'sso_login_platform.Feishu': 'Feishu',
  'sso_login_platform.OIDC': 'OIDC',
}
