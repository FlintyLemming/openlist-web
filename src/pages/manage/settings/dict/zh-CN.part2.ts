/** Groups 6, 7, 8, 9, 10, 11 (52 keys) — §19 Chinese setting labels. */
export const zhSettingsPart2 = {
  // Group 6: index (4)
  search_index: '搜索引擎',
  auto_update_index: '自动更新索引',
  ignore_paths: '忽略索引的路径',
  max_index_depth: '最大索引深度',

  // Group 7: sso (15)
  sso_login_enabled: '启用单点登录（SSO）',
  sso_login_platform: '单点登录平台',
  sso_client_id: '客户端 ID（Client ID）',
  sso_client_secret: '客户端密钥（Client Secret）',
  sso_oidc_username_key: 'OIDC 用户名字段',
  sso_organization_name: '组织名称',
  sso_application_name: '应用名称',
  sso_endpoint_name: '服务端点地址',
  sso_jwt_public_key: 'JWT 公钥',
  sso_extra_scopes: '额外权限范围（Scopes）',
  sso_auto_register: '允许首次登录自动注册',
  sso_default_dir: '自动注册默认目录',
  sso_default_permission: '自动注册默认权限位',
  sso_compatibility_mode: '兼容模式（页面跳转而非弹窗）',
  sso_postmessage_origin: '弹窗消息允许来源（Origin）',

  // Group 8: ldap (10)
  ldap_login_enabled: '启用 LDAP 登录',
  ldap_server: 'LDAP 服务器地址',
  ldap_skip_tls_verify: '跳过 TLS 证书校验',
  ldap_manager_dn: '管理员 DN',
  ldap_manager_password: '管理员密码',
  ldap_user_search_base: '用户搜索基准 DN',
  ldap_user_search_filter: '用户搜索过滤条件',
  ldap_default_dir: '新用户默认目录',
  ldap_default_permission: '新用户默认权限位',
  ldap_login_tips: 'LDAP 登录提示文字',

  // Group 9: s3 (3)
  s3_access_key_id: 'S3 访问密钥 ID（Access Key ID）',
  s3_secret_access_key: 'S3 访问私钥（Secret Access Key）',
  s3_buckets: 'S3 存储桶列表',

  // Group 10: ftp (7)
  ftp_public_host: 'FTP 公网主机地址',
  ftp_pasv_port_map: '被动模式端口映射',
  ftp_mandatory_tls: '强制使用 TLS 加密',
  ftp_implicit_tls: '启用隐式 TLS',
  ftp_tls_private_key_path: 'TLS 私钥文件路径',
  ftp_tls_public_cert_path: 'TLS 公钥证书路径',
  sftp_disable_password_login: '禁用 SFTP 密码登录（仅允许公钥）',

  // Group 11: traffic (13)
  offline_download_task_threads_num: '离线下载并发数',
  offline_download_transfer_task_threads_num: '离线转存并发数',
  upload_task_threads_num: '上传任务并发数',
  copy_task_threads_num: '复制任务并发数',
  move_task_threads_num: '移动任务并发数',
  decompress_download_task_threads_num: '解压下载并发数',
  decompress_upload_task_threads_num: '解压上传并发数',
  max_client_download_speed: '客户端下载限速（KB/s）',
  max_client_upload_speed: '客户端上传限速（KB/s）',
  max_server_download_speed: '服务端下载限速（KB/s）',
  max_server_upload_speed: '服务端上传限速（KB/s）',
  multipart_enabled: '启用分片上传',
  multipart_chunk_size: '分片大小（MB）',
} as const
