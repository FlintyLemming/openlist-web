import type { zhSettingsPart2 } from './zh-CN.part2'

/** Ported from OpenList-Frontend@v4.2.10 src/lang/en/settings.json (MIT). */
export const enSettingsPart2: Record<keyof typeof zhSettingsPart2, string> = {
  // Group 6: index (4)
  search_index: 'Search index',
  auto_update_index: 'Auto update index',
  ignore_paths: 'Ignore paths',
  max_index_depth: 'Max index depth',

  // Group 7: sso (15)
  sso_login_enabled: 'SSO login enabled',
  sso_login_platform: 'SSO login platform',
  sso_client_id: 'SSO client id',
  sso_client_secret: 'SSO client secret',
  sso_oidc_username_key: 'SSO oidc username key',
  sso_organization_name: 'SSO organization name',
  sso_application_name: 'SSO application name',
  sso_endpoint_name: 'SSO endpoint name',
  sso_jwt_public_key: 'SSO jwt public key',
  sso_extra_scopes: 'SSO extra scopes',
  sso_auto_register: 'SSO auto register',
  sso_default_dir: 'SSO default dir',
  sso_default_permission: 'SSO default permission',
  sso_compatibility_mode: 'SSO compatibility mode',
  sso_postmessage_origin: 'Sso postmessage origin',

  // Group 8: ldap (10)
  ldap_login_enabled: 'Ldap login enabled',
  ldap_server: 'Ldap server',
  ldap_skip_tls_verify: 'Ldap skip tls verify',
  ldap_manager_dn: 'Ldap manager dn',
  ldap_manager_password: 'Ldap manager password',
  ldap_user_search_base: 'Ldap user search base',
  ldap_user_search_filter: 'Ldap user search filter',
  ldap_default_dir: 'Ldap default dir',
  ldap_default_permission: 'Ldap default permission',
  ldap_login_tips: 'Ldap login tips',

  // Group 9: s3 (3)
  s3_access_key_id: 'S3 access key id',
  s3_secret_access_key: 'S3 secret access key',
  s3_buckets: 'S3 buckets',

  // Group 10: ftp (7)
  ftp_public_host: 'Ftp public host',
  ftp_pasv_port_map: 'Ftp pasv port map',
  ftp_mandatory_tls: 'Ftp mandatory tls',
  ftp_implicit_tls: 'Ftp implicit tls',
  ftp_tls_private_key_path: 'Ftp tls private key path',
  ftp_tls_public_cert_path: 'Ftp tls public cert path',
  sftp_disable_password_login: 'Sftp disable password login',

  // Group 11: traffic (13)
  offline_download_task_threads_num: 'Offline download task threads num',
  offline_download_transfer_task_threads_num: 'Offline download transfer task threads num',
  upload_task_threads_num: 'Upload task threads num',
  copy_task_threads_num: 'Copy task threads num',
  move_task_threads_num: 'Move task threads num',
  decompress_download_task_threads_num: 'Decompress download task threads num',
  decompress_upload_task_threads_num: 'Decompress upload task threads num',
  max_client_download_speed: 'Max client download speed',
  max_client_upload_speed: 'Max client upload speed',
  max_server_download_speed: 'Max server download speed',
  max_server_upload_speed: 'Max server upload speed',
  multipart_enabled: 'Enable multipart upload',
  multipart_chunk_size: 'Multipart upload chunk size (MB)',
}
