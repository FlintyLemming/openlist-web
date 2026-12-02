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

export const zhSettingHelps = {
  // Group 4: global (6)
  ignore_system_files: '开启后，上传时自动忽略常见系统文件（.DS_Store、desktop.ini、Thumbs.db 以及以 ._ 开头的文件）',
  seed_site_url: '配置后，在生成的传输种子来源中嵌入此公网基础地址',
  seed_default_matrix: '右键生成传输种子时使用的默认哈希矩阵配置',
  seed_cas_direct_access: '打开单文件 CAS 种子时，立即将其秒传恢复到同目录并直接预览',
  seed_auto_generate_policy: '全局上传附带种子生成策略；各存储可按需继承或覆盖，同时保持默认关闭的安全策略',
  seed_default_trackers: '生成 Torrent 种子时默认提供的 Tracker 列表（每行一个）',
  // Group 6: index (2)
  ignore_paths: '每行一个路径',
  max_index_depth: '索引遍历的最大深度',
  // Group 11: traffic (1)
  multipart_chunk_size: '分片上传的单片大小（单位 MB，正整数），请小于 CDN 的单次请求体上限；每个活跃会话在服务端磁盘最多缓存 8 个分片',
} as const

export const ALL_SETTING_KEYS = Object.keys(zhSettings) as (keyof typeof zhSettings)[]
