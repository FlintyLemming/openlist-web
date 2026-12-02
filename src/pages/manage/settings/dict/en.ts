import type { zhSettingHelps, zhSettingOpts, zhSettings } from './zh-CN'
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
  'sso_login_platform.Github': 'GitHub',
  'sso_login_platform.Microsoft': 'Microsoft',
  'sso_login_platform.Google': 'Google',
  'sso_login_platform.Dingtalk': 'Dingtalk',
  'sso_login_platform.Feishu': 'Feishu',
  'sso_login_platform.OIDC': 'OIDC',
}

export const enSettingHelps: Record<keyof typeof zhSettingHelps, string> = {
  // Group 4: global (6)
  ignore_system_files: 'When enabled, ignores common system files during upload (.DS_Store, desktop.ini, Thumbs.db, and files starting with ._)',
  seed_site_url: 'Public base URL embedded in generated transfer seed sources when configured',
  seed_default_matrix: 'Default right-click hash matrix for transfer seed generation',
  seed_cas_direct_access: 'When opening a single-file CAS seed, immediately rapid-upload it into the same folder and preview the restored file',
  seed_auto_generate_policy: 'Global upload sidecar policy; storage-specific inheritance can be layered without changing the safe default',
  seed_default_trackers: 'Default tracker list offered when generating torrent seeds (one tracker per line)',
  // Group 6: index (2)
  ignore_paths: 'one path per line',
  max_index_depth: 'max depth of index',
  // Group 11: traffic (1)
  multipart_chunk_size: "chunk size of multipart upload in MB (positive integer), keep it under your CDN's request body limit; each active session buffers up to 8 chunks on the server's disk",
}
