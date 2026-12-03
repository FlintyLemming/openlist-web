#!/bin/sh
# Switch an OpenList run by an OpenWrt package (OpenList-OpenWRT, or the openlist package
# of ImmortalWrt) to the openlist-web frontend.
#
# On OpenWrt, /etc/init.d/openlist rebuilds config.json from UCI (/etc/config/openlist)
# every time OpenList starts and never takes "dist_dir" from UCI: OpenList-OpenWRT
# always writes "dist_dir": "", ImmortalWrt leaves it out. Editing config.json by hand
# is therefore undone by the next restart, and UCI has no dist_dir option to set
# instead. This script installs the openlist-web release into <data dir>/openlist-web,
# teaches the init script a "dist_dir" UCI option (unless it already reads one), sets
# that option and restarts OpenList.
#
#   sh -c "$(wget -qO- https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy-openwrt.sh)"
#
# deploy.sh hands off to this script when it finds the package. Plain POSIX sh, because
# OpenWrt ships BusyBox ash and no bash. Run with --help for options.

set -eu

DEFAULT_REPO="FlintyLemming/openlist-web"
SCRIPT_URL="https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy-openwrt.sh"
ARCHIVE_NAME="openlist-web-dist.tar.gz"
CHECKSUM_NAME="SHA256SUMS.txt"
WEB_DIR_NAME="openlist-web"
SERVICE="openlist"
UCI_CONFIG="openlist"
# The init script of the package; overridable for the tests.
INIT_SCRIPT="${OPENLIST_WEB_INIT_SCRIPT:-/etc/init.d/openlist}"
# apk keeps an init script that was changed and puts the packaged one next to it.
APK_NEW="${INIT_SCRIPT}.apk-new"
# Seconds to wait for OpenList to finish starting after the restart.
HEALTH_WAIT="${OPENLIST_WEB_HEALTH_WAIT:-60}"
# OpenList-OpenWRT's default settings (data.db) point the favicon, logo and audio cover at
# /assets/logo.svg and load /assets/polyfill.min.js in customize_head. Only the built-in
# frontend has these files, so they are carried over into openlist-web.
LEGACY_ASSETS="logo.svg logo.png polyfill.min.js"

# Lines added to the init script, marked with "# openlist-web". The guard falls back to
# the built-in frontend when the directory is gone (deleted, or a USB disk not mounted
# yet) instead of letting OpenList exit on the missing index.html.
PATCH_GUARD='[ -z "$dist_dir" ] || [ -f "$dist_dir/index.html" ] || { logger -t openlist "openlist-web: no index.html in $dist_dir, using the built-in frontend"; dist_dir=""; } # openlist-web'
PATCH_JSON='json_add_string "dist_dir" "$dist_dir" # openlist-web'
PATCH_GET_OPENWRT='config_get dist_dir $1 dist_dir "" # openlist-web'
PATCH_LOCAL_IMMORTALWRT='local dist_dir # openlist-web'
PATCH_GET_IMMORTALWRT='config_get dist_dir "config" "dist_dir" "" # openlist-web'

OPT_DIR=""
OPT_VERSION="latest"
OPT_MIRROR=""
OPT_MIRROR_SET=0
OPT_REPO="$DEFAULT_REPO"
OPT_BASE_URL=""
OPT_VERIFY=1
OPT_NO_RESTART=0
OPT_REVERT=0
OPT_YES=0
OPT_DRY_RUN=0
OPT_ALLOW_CDN=0

TMP_DIR=""
STAGE_DIR=""
OLD_WEB_DIR=""          # the previous install while the new one is moved in
INIT_TMP=""
INTERACTIVE=0
ANSWER=""

ARCHIVE_URL=""
CHECKSUM_URL=""
RELEASE_VERSION=""
INSTALLED_VERSION=""

INIT_LAYOUT=""          # openwrt (OpenList-OpenWRT) | immortalwrt
INIT_STATE=""           # supported | patchable | unknown
INIT_SOURCE=""          # the init script to build on: INIT_SCRIPT, or APK_NEW after an upgrade
DIST_OPTION="dist_dir"  # the UCI option the init script reads dist_dir from
PACKAGE_LABEL=""
UCI_SECTION=""
INIT_BACKUP=""          # the init script as the package shipped it
INIT_REPLACED=""        # the init script an apk-new replaced

DATA_DIR=""             # where config.json and data.db live
WEB_DIR=""              # where the frontend is installed: $DATA_DIR/openlist-web
CURRENT_DIST_DIR=""     # dist_dir from UCI
NEW_DIST_DIR=""
ENABLED=1
LOG_ENABLED=1
LOG_PATH=""
CDN=""
CDN_OPTION=""
LOCAL_URL=""            # the running OpenList on loopback, for LEGACY_ASSETS
MISSING_ASSETS=""
HEALTH=""               # ok | wrong | down | unknown

log() {
  printf '[openlist-web] %s\n' "$*"
}

warn() {
  printf '[openlist-web] 警告: %s\n' "$*" >&2
}

die() {
  printf '[openlist-web] 错误: %s\n' "$*" >&2
  exit 1
}

cleanup() {
  if [ -n "$INIT_TMP" ] && [ -f "$INIT_TMP" ]; then
    rm -f "$INIT_TMP" 2>/dev/null || true
  fi
  if [ -n "$STAGE_DIR" ] && [ -d "$STAGE_DIR" ]; then
    rm -rf "$STAGE_DIR" 2>/dev/null || true
  fi
  # Interrupted between the two renames: put the previous install back.
  if [ -n "$OLD_WEB_DIR" ] && [ -d "$OLD_WEB_DIR" ] && [ ! -e "$WEB_DIR" ]; then
    mv "$OLD_WEB_DIR" "$WEB_DIR" 2>/dev/null || true
  fi
  if [ -n "$TMP_DIR" ] && [ -d "$TMP_DIR" ]; then
    rm -rf "$TMP_DIR" 2>/dev/null || true
  fi
}

trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

print_help() {
  cat <<EOF
openlist-web 部署脚本（OpenWrt 版）：把用 OpenWrt 软件包（OpenList-OpenWRT 或 ImmortalWrt
自带的 openlist、luci-app-openlist，用 opkg / apk 安装）运行的 OpenList 切换为 openlist-web 前端。

OpenWrt 上 /etc/init.d/openlist 每次启动都会用 UCI 配置（/etc/config/openlist）重新生成
config.json，而且不会从 UCI 读取 "dist_dir"，所以直接修改 config.json 会在重启后失效。
本脚本会:
  1. 下载并校验 openlist-web，放到 <数据目录>/openlist-web（默认 /etc/openlist/openlist-web）；
  2. 让 /etc/init.d/openlist 读取 UCI 选项 dist_dir（已经支持时跳过）；
  3. 在 UCI 中设置 dist_dir，然后重启 OpenList。
再次运行即可更新。openlist 软件包升级后如果界面回到了原版，重新运行本脚本即可。

用法（在 OpenWrt 的 SSH 终端以 root 执行）:
  sh -c "\$(wget -qO- ${SCRIPT_URL})"
  sh -c "\$(wget -qO- ${SCRIPT_URL})" _ [选项]

选项:
  -v, --version <版本>      要安装的版本，如 v0.2.0（默认 latest）
  -m, --mirror <地址>       GitHub 下载加速前缀，如 https://gh-proxy.com/
                            （也可以设置 GITHUB_PROXY 环境变量）
      --no-restart          只放置文件、修改配置，不重启 OpenList
      --revert              切回 OpenList 原版内置前端（删除 UCI 选项 dist_dir 并重启）
  -y, --yes                 不询问确认，直接执行
      --dry-run             只检测并显示将要执行的操作，不做任何修改
      --allow-cdn           UCI 中设置了 CDN 时仍然继续（CDN 上必须放的是 openlist-web 的文件）
  -d, --dir <路径>          可以不填：数据目录由软件包决定，填写时必须与它一致
  -r, --repo <owner/repo>   下载 Release 的 GitHub 仓库（默认 ${DEFAULT_REPO}）
      --base-url <地址>     改为从 <地址>/${ARCHIVE_NAME} 和 <地址>/${CHECKSUM_NAME} 下载
      --no-verify           跳过 SHA256 校验（不推荐）
  -h, --help                显示本帮助

示例:
  # 使用下载加速（脚本本身也通过加速地址下载）
  sh -c "\$(wget -qO- https://gh-proxy.com/${SCRIPT_URL})" _ --mirror https://gh-proxy.com/

  # 切回原版前端
  sh -c "\$(wget -qO- ${SCRIPT_URL})" _ --revert
EOF
}

parse_args() {
  while [ "$#" -gt 0 ]; do
    case "$1" in
      -d|--dir)
        [ "$#" -ge 2 ] || die "选项 $1 需要一个值。"
        OPT_DIR="$2"; shift 2 ;;
      --dir=*)
        OPT_DIR="${1#*=}"; shift ;;
      -v|--version)
        [ "$#" -ge 2 ] || die "选项 $1 需要一个值。"
        OPT_VERSION="$2"; shift 2 ;;
      --version=*)
        OPT_VERSION="${1#*=}"; shift ;;
      -m|--mirror)
        [ "$#" -ge 2 ] || die "选项 $1 需要一个值。"
        OPT_MIRROR="$2"; OPT_MIRROR_SET=1; shift 2 ;;
      --mirror=*)
        OPT_MIRROR="${1#*=}"; OPT_MIRROR_SET=1; shift ;;
      -r|--repo)
        [ "$#" -ge 2 ] || die "选项 $1 需要一个值。"
        OPT_REPO="$2"; shift 2 ;;
      --repo=*)
        OPT_REPO="${1#*=}"; shift ;;
      --base-url)
        [ "$#" -ge 2 ] || die "选项 $1 需要一个值。"
        OPT_BASE_URL="$2"; shift 2 ;;
      --base-url=*)
        OPT_BASE_URL="${1#*=}"; shift ;;
      --container|--container=*|--service|--service=*)
        die "OpenWrt 软件包由 procd 管理，不支持 ${1%%=*}。Docker 中运行的 OpenList 请用 bash 运行 deploy.sh（可先执行 opkg install bash 或 apk add bash）。" ;;
      --no-verify) OPT_VERIFY=0; shift ;;
      --no-restart) OPT_NO_RESTART=1; shift ;;
      --revert) OPT_REVERT=1; shift ;;
      --allow-cdn) OPT_ALLOW_CDN=1; shift ;;
      -y|--yes) OPT_YES=1; shift ;;
      --dry-run) OPT_DRY_RUN=1; shift ;;
      -h|--help) print_help; exit 0 ;;
      -*) die "未知选项: $1（使用 --help 查看用法）" ;;
      *) die "无法识别的参数: $1（使用 --help 查看用法）" ;;
    esac
  done
}

strip_trailing_slashes() {
  local s="$1"
  while [ "$s" != "/" ] && [ "${s%/}" != "$s" ]; do
    s="${s%/}"
  done
  printf '%s' "$s"
}

# Physical absolute path of an existing directory.
phys_dir() {
  (cd -P -- "$1" 2>/dev/null && pwd -P)
}

# Trim whitespace and one pair of surrounding quotes from typed or pasted input.
clean_input() {
  local s="$1"
  s="${s#"${s%%[![:space:]]*}"}"
  s="${s%"${s##*[![:space:]]}"}"
  case "$s" in
    \"*\"|\'*\')
      if [ "${#s}" -ge 2 ]; then
        s="${s#?}"
        s="${s%?}"
      fi
      ;;
  esac
  printf '%s' "$s"
}

# ---------------------------------------------------------------------------
# Prompts. They read the terminal, not stdin, so they also work under
# `wget -qO- ... | sh`. OPENLIST_WEB_TTY points them at another file (the tests use it).
# ---------------------------------------------------------------------------

open_tty() {
  local tty="${OPENLIST_WEB_TTY:-/dev/tty}"
  # Probe in a subshell: a failed redirection on `exec` ends a POSIX shell.
  if (exec 3<"$tty") 2>/dev/null; then
    exec 3<"$tty"
    INTERACTIVE=1
  fi
}

# ask <question> [default]: sets ANSWER.
ask() {
  local question="$1" default="${2:-}" reply=""
  if [ -n "$default" ]; then
    printf '%s [%s]: ' "$question" "$default" >&2
  else
    printf '%s: ' "$question" >&2
  fi
  if ! IFS= read -r reply <&3 && [ -z "$reply" ]; then
    printf '\n' >&2
    die "没有读到输入，已取消。"
  fi
  reply="$(clean_input "$reply")"
  ANSWER="${reply:-$default}"
}

# ask_yes_no <question> <y|n>: succeeds when the answer is yes.
ask_yes_no() {
  local question="$1" default="$2" hint="[Y/n]"
  if [ "$default" != "y" ]; then
    hint="[y/N]"
  fi
  ask "$question $hint"
  case "$ANSWER" in
    "") [ "$default" = "y" ] ;;
    y|Y|yes|Yes|YES) return 0 ;;
    *) return 1 ;;
  esac
}

# ---------------------------------------------------------------------------
# The package: its init script and UCI settings
# ---------------------------------------------------------------------------

uci_get() {
  uci -q get "${UCI_SECTION}.$1" 2>/dev/null || true
}

# Same truth values as config_get_bool in /lib/functions.sh.
uci_bool() {
  case "$1" in
    1|on|true|yes|enabled) return 0 ;;
    *) return 1 ;;
  esac
}

detect_package() {
  if [ ! -f "$INIT_SCRIPT" ]; then
    die "没有找到 $INIT_SCRIPT。本脚本只适用于用 OpenWrt 软件包（opkg / apk 安装的 openlist）运行的 OpenList；Docker 或二进制部署请使用 deploy.sh。"
  fi
  command -v uci >/dev/null 2>&1 || die "没有找到 uci 命令，当前系统看起来不是 OpenWrt。"
  if [ "$(uci -q get "${UCI_CONFIG}.@openlist[0]" 2>/dev/null || true)" != "openlist" ]; then
    die "UCI 中没有 openlist 配置（/etc/config/openlist），请确认 openlist 软件包已正确安装。"
  fi
}

# classify_init <file>: which init script is this, and does it already read "dist_dir"
# from UCI (upstream support, or this script ran before), can we add it, or is it a
# layout we do not know? Sets INIT_LAYOUT, INIT_STATE, DIST_OPTION, PACKAGE_LABEL and
# UCI_SECTION.
#   immortalwrt: the openlist package of ImmortalWrt. Builds config.json with its
#                uci_json_add_* helpers from the UCI section named "config" and leaves
#                "dist_dir" out.
#   openwrt:     OpenList-OpenWRT. One config_get per option in get_config, run for
#                every section (so the last one wins), and json_add_string "dist_dir" ""
#                hard-coded in start_service.
classify_init() {
  local file="$1" option=""
  DIST_OPTION="dist_dir"
  if grep -Eq '^[[:space:]]*uci_json_add_string[[:space:]]*\(\)' "$file"; then
    INIT_LAYOUT="immortalwrt"
    PACKAGE_LABEL="ImmortalWrt 的 openlist 软件包"
    UCI_SECTION="${UCI_CONFIG}.config"
    option="$(sed -n 's/^[[:space:]]*uci_json_add_string[[:space:]]\{1,\}"dist_dir"[[:space:]]\{1,\}"\([A-Za-z0-9_]\{1,\}\)".*/\1/p' "$file" | head -n 1)"
    if [ -z "$option" ] && grep -Eq '^[[:space:]]*json_add_string[[:space:]]+"dist_dir"[[:space:]]+"\$\{?dist_dir\}?"' "$file"; then
      option="$(sed -n 's/^[[:space:]]*config_get[[:space:]]\{1,\}dist_dir[[:space:]]\{1,\}"\{0,1\}config"\{0,1\}[[:space:]]\{1,\}"\{0,1\}\([A-Za-z0-9_]\{1,\}\)"\{0,1\}.*/\1/p' "$file" | head -n 1)"
    fi
    if [ -n "$option" ]; then
      INIT_STATE="supported"
      DIST_OPTION="$option"
    elif ! grep -q 'dist_dir' "$file" \
      && grep -Eq '^[[:space:]]*json_add_string[[:space:]]+"bleve_dir"' "$file"; then
      INIT_STATE="patchable"
    else
      INIT_STATE="unknown"
    fi
    return 0
  fi

  INIT_LAYOUT="openwrt"
  PACKAGE_LABEL="OpenList-OpenWRT 软件包"
  UCI_SECTION="${UCI_CONFIG}.@openlist[-1]"
  option="$(sed -n 's/^[[:space:]]*config_get[[:space:]]\{1,\}dist_dir[[:space:]]\{1,\}"\{0,1\}\$1"\{0,1\}[[:space:]]\{1,\}"\{0,1\}\([A-Za-z0-9_]\{1,\}\)"\{0,1\}.*/\1/p' "$file" | head -n 1)"
  if [ -n "$option" ] \
    && grep -Eq '^[[:space:]]*json_add_string[[:space:]]+"?dist_dir"?[[:space:]]+"\$\{?dist_dir\}?"' "$file"; then
    INIT_STATE="supported"
    DIST_OPTION="$option"
  elif { [ -n "$option" ] || grep -Eq '^[[:space:]]*config_get[[:space:]]+data_dir[[:space:]]' "$file"; } \
    && grep -Eq '^[[:space:]]*json_add_string[[:space:]]+"dist_dir"[[:space:]]+""[[:space:]]*$' "$file"; then
    INIT_STATE="patchable"
    # A half-done manual edit already names the option.
    [ -z "$option" ] || DIST_OPTION="$option"
  else
    INIT_STATE="unknown"
  fi
}

# Picks the init script to build on. After an apk upgrade the packaged one waits in
# APK_NEW while the old (patched) one stays in place; deploying adopts APK_NEW.
choose_init_source() {
  INIT_SOURCE="$INIT_SCRIPT"
  if [ "$OPT_REVERT" -eq 0 ] && [ -f "$APK_NEW" ]; then
    INIT_SOURCE="$APK_NEW"
  fi
  classify_init "$INIT_SOURCE"
}

# Reads the settings the init script uses, with the same defaults.
read_settings() {
  local value enabled_default log_on site_url port
  case "$INIT_LAYOUT" in
    immortalwrt)
      # That init script sets CONF_DIR="/etc/$CONF" (data) and RUN_DIR="/var/run/$CONF"
      # at its top and logs to "$RUN_DIR/log/openlist.log"; its UCI has no paths.
      value="$(grep -E '^(CONF|CONF_DIR|RUN_DIR)="[^"`]*"[[:space:]]*$' "$INIT_SOURCE" 2>/dev/null \
        | grep -v '[$][(]' | (
          CONF="openlist" CONF_DIR="" RUN_DIR=""
          while IFS= read -r line; do eval "$line"; done
          printf '%s|%s' "${CONF_DIR:-/etc/$CONF}" "${RUN_DIR:-/var/run/$CONF}"
        ))" || value=""
      DATA_DIR="${value%%|*}"
      DATA_DIR="${DATA_DIR:-/etc/openlist}"
      value="${value#*|}"
      LOG_PATH="${value:-/var/run/openlist}"
      LOG_PATH="${LOG_PATH%/}/log/openlist.log"
      log_on="$(uci_get log_enable)"
      enabled_default=0
      CDN_OPTION="site_cdn"
      port="$(uci_get listen_http_port)"
      port="${port:-5244}"
      ;;
    *)
      DATA_DIR="$(uci_get data_dir)"
      DATA_DIR="${DATA_DIR:-/etc/openlist}"
      LOG_PATH="$(uci_get log_path)"
      LOG_PATH="${LOG_PATH:-/var/log/openlist.log}"
      log_on="$(uci_get log)"
      enabled_default=1
      CDN_OPTION="cdn"
      port="$(uci_get port)"
      port="${port:-5244}"
      # With ssl=1 the port speaks HTTPS only.
      if uci_bool "$(uci_get ssl)"; then port=""; fi
      ;;
  esac
  case "$DATA_DIR" in
    /*) ;;
    *) die "UCI 中的 data_dir 不是绝对路径: $DATA_DIR" ;;
  esac
  DATA_DIR="$(strip_trailing_slashes "$DATA_DIR")"
  WEB_DIR="${DATA_DIR%/}/${WEB_DIR_NAME}"
  CURRENT_DIST_DIR="$(uci_get "$DIST_OPTION")"
  CDN="$(uci_get "$CDN_OPTION")"

  value="$(uci_get enabled)"
  if uci_bool "${value:-$enabled_default}"; then ENABLED=1; else ENABLED=0; fi
  if uci_bool "${log_on:-1}"; then LOG_ENABLED=1; else LOG_ENABLED=0; fi

  # OpenList serves under the path of site_url.
  site_url="$(uci_get site_url)"
  case "$site_url" in
    *://*/*) site_url="/${site_url#*://*/}" ;;
    *://*) site_url="" ;;
  esac
  site_url="$(strip_trailing_slashes "$site_url")"
  [ "$site_url" != "/" ] || site_url=""
  LOCAL_URL=""
  case "$port" in
    ''|*[!0-9]*) ;;
    *) LOCAL_URL="http://127.0.0.1:${port}${site_url}" ;;
  esac
}

# --dir is optional here; when given it has to be the data directory of the package.
check_dir_option() {
  local given want
  [ -n "$OPT_DIR" ] || return 0
  given="$OPT_DIR"
  if [ -f "$given" ] && [ "${given##*/}" = "config.json" ]; then
    given="${given%/*}"
  fi
  given="$(phys_dir "$given" || true)"
  want="$(phys_dir "$DATA_DIR" || true)"
  if [ -n "$given" ] && [ -n "$want" ] && { [ "$given" = "$want" ] || [ "$given/data" = "$want" ]; }; then
    return 0
  fi
  die "--dir 指定的是 $OPT_DIR，但 OpenWrt 软件包的数据目录由 $INIT_SCRIPT 和 UCI 决定（当前为 $DATA_DIR）。不加 --dir 重新运行即可。"
}

# When UCI sets a CDN, OpenList redirects /assets/, /images/, /static/ and /streamer/
# there, where the openlist-web files usually are not.
check_cdn() {
  [ -n "$CDN" ] && [ "$OPT_REVERT" -eq 0 ] && [ "$OPT_ALLOW_CDN" -eq 0 ] || return 0
  if [ "$OPT_DRY_RUN" -eq 1 ]; then
    warn "UCI 中设置了 CDN（$CDN），实际部署时会停止。见下方说明。"
    return 0
  fi
  die "UCI 中设置了 CDN（$CDN）：OpenList 会把 /assets/ 等请求重定向到这个地址，那里没有 openlist-web 的文件，页面会打不开。请先清空 CDN 设置（uci delete ${UCI_SECTION}.${CDN_OPTION} && uci commit ${UCI_CONFIG}）再运行；如果这个 CDN 上放的就是 openlist-web 的文件，加上 --allow-cdn 运行。"
}

manual_init_hint() {
  if [ "$INIT_LAYOUT" = "immortalwrt" ]; then
    printf '%s\n' \
      "请手动修改 $INIT_SCRIPT：在 json_add_string \"bleve_dir\" 那一行后面加入两行 config_get dist_dir \"config\" \"dist_dir\" \"\" 和 json_add_string \"dist_dir\" \"\$dist_dir\"，"
  else
    printf '%s\n' \
      "请手动修改 $INIT_SCRIPT：在 get_config 中加入一行 config_get dist_dir \$1 dist_dir \"\"，" \
      "并把 json_add_string \"dist_dir\" \"\" 改为 json_add_string \"dist_dir\" \"\$dist_dir\"，"
  fi
  printf '%s\n' "然后执行 uci set ${UCI_SECTION}.dist_dir='$WEB_DIR' && uci commit ${UCI_CONFIG} && $INIT_SCRIPT restart"
}

# Writes INIT_SOURCE with a "dist_dir" UCI option added to $1.
#   openwrt:     read it in get_config next to data_dir; write it into config.json
#                instead of the hard-coded "".
#   immortalwrt: read it from the "config" section and write it next to bleve_dir.
build_patched_init() {
  local out="$1" add_get=1
  if [ "$INIT_LAYOUT" = "immortalwrt" ]; then
    OLW_LOCAL="$PATCH_LOCAL_IMMORTALWRT" OLW_GET="$PATCH_GET_IMMORTALWRT" \
      OLW_GUARD="$PATCH_GUARD" OLW_JSON="$PATCH_JSON" awk '
      BEGIN { loc = ENVIRON["OLW_LOCAL"]; get = ENVIRON["OLW_GET"]; guard = ENVIRON["OLW_GUARD"]; json = ENVIRON["OLW_JSON"] }
      !done && /^[ \t]*json_add_string[ \t]+"bleve_dir"/ {
        print
        match($0, /^[ \t]*/)
        indent = substr($0, 1, RLENGTH)
        print indent loc
        print indent get
        print indent guard
        print indent json
        done = 1
        next
      }
      { print }
      END { if (!done) exit 1 }
    ' "$INIT_SOURCE" > "$out"
    return
  fi
  # A half-done manual edit may already have the config_get line.
  if grep -Eq '^[[:space:]]*config_get[[:space:]]+dist_dir[[:space:]]' "$INIT_SOURCE"; then
    add_get=0
  fi
  OLW_GET="$PATCH_GET_OPENWRT" OLW_GUARD="$PATCH_GUARD" OLW_JSON="$PATCH_JSON" \
    awk -v add_get="$add_get" '
    BEGIN { get = ENVIRON["OLW_GET"]; guard = ENVIRON["OLW_GUARD"]; json = ENVIRON["OLW_JSON"] }
    add_get && !got && /^[ \t]*config_get[ \t]+data_dir[ \t]/ {
      print
      match($0, /^[ \t]*/)
      print substr($0, 1, RLENGTH) get
      got = 1
      next
    }
    /^[ \t]*json_add_string[ \t]+"dist_dir"[ \t]+""[ \t]*$/ {
      match($0, /^[ \t]*/)
      indent = substr($0, 1, RLENGTH)
      print indent guard
      print indent json
      set = 1
      next
    }
    { print }
    END { if ((add_get && !got) || !set) exit 1 }
  ' "$INIT_SOURCE" > "$out"
}

# Puts the init script in place: patched when it does not read dist_dir yet, and the
# packaged one from APK_NEW after an apk upgrade. The result is checked before it goes
# in, and the file is replaced by a rename, so a failure or a full flash never leaves a
# broken or truncated init script behind.
update_init_script() {
  local patched="$TMP_DIR/openlist.init" source="$INIT_SOURCE" patching=0
  [ "$INIT_STATE" != "patchable" ] || patching=1
  if [ "$patching" -eq 1 ]; then
    if ! build_patched_init "$patched"; then
      die "无法修改 $source，没有找到需要修改的位置。$(manual_init_hint)"
    fi
  else
    cp "$source" "$patched" || die "无法读取 $source"
  fi
  if ! sh -n "$patched" 2>/dev/null; then
    die "修改后的 $INIT_SCRIPT 没有通过语法检查，原文件没有改动。$(manual_init_hint)"
  fi
  classify_init "$patched"
  if [ "$INIT_STATE" != "supported" ]; then
    die "修改后没能确认 $INIT_SCRIPT 会读取 dist_dir，原文件没有改动。$(manual_init_hint)"
  fi
  CURRENT_DIST_DIR="$(uci_get "$DIST_OPTION")"

  if [ "$patching" -eq 1 ]; then
    # Keep the init script as the package shipped it.
    INIT_BACKUP="${DATA_DIR%/}/openlist.init.orig"
    cp "$source" "$INIT_BACKUP" && chmod 0644 "$INIT_BACKUP" \
      || die "无法备份 $source 到 $INIT_BACKUP"
  fi
  if [ "$source" = "$APK_NEW" ]; then
    # apk kept this one because it was changed; keep a copy of what it had.
    INIT_REPLACED="${DATA_DIR%/}/openlist.init.replaced"
    cp "$INIT_SCRIPT" "$INIT_REPLACED" && chmod 0644 "$INIT_REPLACED" \
      || die "无法备份 $INIT_SCRIPT 到 $INIT_REPLACED"
  fi

  INIT_TMP="$(mktemp "${INIT_SCRIPT%/*}/.openlist-web.XXXXXX")" \
    || die "无法在 ${INIT_SCRIPT%/*} 中创建临时文件。"
  if ! cat "$patched" > "$INIT_TMP" || ! chmod 0755 "$INIT_TMP" || ! mv -f "$INIT_TMP" "$INIT_SCRIPT"; then
    die "写入 $INIT_SCRIPT 失败（剩余空间可能不足），原文件没有改动。"
  fi
  INIT_TMP=""
  if [ "$source" = "$APK_NEW" ]; then
    rm -f "$APK_NEW"
    log "已用软件包更新的 $APK_NEW 替换 $INIT_SCRIPT（旧文件备份为 $INIT_REPLACED${INIT_BACKUP:+；加入了 dist_dir 支持，软件包原版备份为 $INIT_BACKUP}）"
  else
    log "已修改 $INIT_SCRIPT，现在它会读取 UCI 选项 dist_dir（原文件备份为 $INIT_BACKUP）"
  fi
}

set_uci_dist_dir() {
  if [ "$CURRENT_DIST_DIR" = "$NEW_DIST_DIR" ]; then
    log "UCI 选项 dist_dir 已经是 \"$NEW_DIST_DIR\"，无需修改。"
    # uci get also sees changes that were never committed; make sure it is saved.
    uci commit "$UCI_CONFIG" 2>/dev/null || true
    return 0
  fi
  if [ -n "$NEW_DIST_DIR" ]; then
    uci set "${UCI_SECTION}.${DIST_OPTION}=${NEW_DIST_DIR}" || die "设置 UCI 选项 ${UCI_SECTION}.${DIST_OPTION} 失败。"
  else
    uci -q delete "${UCI_SECTION}.${DIST_OPTION}" 2>/dev/null || true
  fi
  uci commit "$UCI_CONFIG" || die "保存 UCI 配置失败（uci commit ${UCI_CONFIG}）。"
  if [ -n "$NEW_DIST_DIR" ]; then
    log "已设置 UCI: ${UCI_SECTION}.${DIST_OPTION}='$NEW_DIST_DIR'"
  else
    log "已删除 UCI 选项 ${UCI_SECTION}.${DIST_OPTION}"
  fi
}

check_permissions() {
  local problem=""
  if [ "$OPT_REVERT" -eq 0 ] && { [ "$INIT_STATE" = "patchable" ] || [ "$INIT_SOURCE" = "$APK_NEW" ]; } \
    && [ ! -w "${INIT_SCRIPT%/*}" ]; then
    problem="${INIT_SCRIPT%/*}"
  elif [ -d "$DATA_DIR" ] && [ ! -w "$DATA_DIR" ]; then
    problem="$DATA_DIR"
  fi
  [ -n "$problem" ] || return 0
  if [ "$OPT_DRY_RUN" -eq 1 ]; then
    warn "当前用户没有写入 $problem 的权限，实际部署时请以 root 用户运行。"
  else
    die "当前用户没有写入 $problem 的权限，请以 root 用户运行。"
  fi
}

# ---------------------------------------------------------------------------
# Release download and installation
# ---------------------------------------------------------------------------

build_download_urls() {
  local version="$OPT_VERSION" mirror="" base=""
  case "$version" in
    ""|*[[:space:]]*|*/*) die "无效的版本号: '$version'" ;;
    latest) ;;
    [0-9]*) version="v${version}" ;;
  esac
  OPT_VERSION="$version"

  if [ -n "$OPT_BASE_URL" ]; then
    base="$(strip_trailing_slashes "$OPT_BASE_URL")"
  else
    [ -n "$OPT_REPO" ] || die "--repo 不能为空。"
    if [ "$version" = "latest" ]; then
      base="https://github.com/${OPT_REPO}/releases/latest/download"
    else
      base="https://github.com/${OPT_REPO}/releases/download/${version}"
    fi
    if [ "$OPT_MIRROR_SET" -eq 1 ]; then
      mirror="$OPT_MIRROR"
    else
      mirror="${GITHUB_PROXY:-}"
    fi
    if [ -n "$mirror" ]; then
      base="$(strip_trailing_slashes "$mirror")/${base}"
    fi
  fi
  ARCHIVE_URL="${base}/${ARCHIVE_NAME}"
  CHECKSUM_URL="${base}/${CHECKSUM_NAME}"
}

# curl is optional on OpenWrt; "wget" there is usually uclient-fetch.
download_file() {
  local url="$1" dest="$2"
  rm -f "$dest"
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --retry 3 --retry-delay 1 -o "$dest" "$url"
  elif command -v wget >/dev/null 2>&1; then
    wget -q -O "$dest" "$url"
  elif command -v uclient-fetch >/dev/null 2>&1; then
    uclient-fetch -q -O "$dest" "$url"
  else
    die "没有找到 curl、wget 或 uclient-fetch，请先安装其中之一（如 opkg install curl 或 apk add curl）。"
  fi
}

# One quick try, for the OpenList on loopback.
fetch_local() {
  local url="$1" dest="$2"
  rm -f "$dest"
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 5 -o "$dest" "$url" 2>/dev/null
  elif command -v wget >/dev/null 2>&1; then
    wget -q -T 5 -O "$dest" "$url" 2>/dev/null
  else
    return 1
  fi
}

compute_sha256() {
  local file="$1" out=""
  if command -v sha256sum >/dev/null 2>&1; then
    out="$(sha256sum "$file")"
  elif command -v openssl >/dev/null 2>&1; then
    out="$(openssl dgst -sha256 "$file")"
    out="${out##* }"
  else
    die "没有找到 SHA256 工具（sha256sum 或 openssl）。可以使用 --no-verify 跳过校验。"
  fi
  printf '%s\n' "${out%%[[:space:]]*}" | tr 'A-F' 'a-f'
}

extract_expected_sha256() {
  local sums_file="$1" asset_name="$2" line="" hash="" file="" cr
  cr="$(printf '\r')"
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%"$cr"}"
    case "$line" in
      ""|\#*) continue ;;
    esac
    hash="${line%%[[:space:]]*}"
    file="${line#"$hash"}"
    file="${file#"${file%%[![:space:]]*}"}"
    file="${file#\*}"
    file="${file#./}"
    if [ "$file" = "$asset_name" ]; then
      hash="$(printf '%s' "$hash" | tr 'A-F' 'a-f')"
      if [ "${#hash}" -ne 64 ]; then
        return 1
      fi
      case "$hash" in
        *[!0-9a-f]*) return 1 ;;
      esac
      printf '%s\n' "$hash"
      return 0
    fi
  done < "$sums_file"
  return 1
}

# Downloads, verifies and extracts the release into $TMP_DIR/extracted.
fetch_release() {
  local archive="$TMP_DIR/$ARCHIVE_NAME" sums="$TMP_DIR/$CHECKSUM_NAME" expected actual
  command -v tar >/dev/null 2>&1 || die "需要 tar，请先安装。"

  log "正在下载 $ARCHIVE_URL"
  if ! download_file "$ARCHIVE_URL" "$archive"; then
    if [ -z "$OPT_BASE_URL" ]; then
      die "下载失败: $ARCHIVE_URL。请检查网络和版本号，或使用 --mirror <加速地址> 重试。"
    fi
    die "下载失败: $ARCHIVE_URL"
  fi

  if [ "$OPT_VERIFY" -eq 1 ]; then
    if ! download_file "$CHECKSUM_URL" "$sums"; then
      die "下载失败: $CHECKSUM_URL（如确定要跳过校验，可使用 --no-verify）。"
    fi
    expected="$(extract_expected_sha256 "$sums" "$ARCHIVE_NAME")" \
      || die "$CHECKSUM_NAME 中没有 $ARCHIVE_NAME 的有效 SHA256。"
    actual="$(compute_sha256 "$archive")"
    if [ "$actual" != "$expected" ]; then
      die "SHA256 校验失败（期望 $expected，实际 $actual），没有做任何修改。"
    fi
    log "SHA256 校验通过。"
  else
    warn "已跳过 SHA256 校验（--no-verify）。"
  fi

  mkdir -p "$TMP_DIR/extracted"
  tar -xzf "$archive" -C "$TMP_DIR/extracted" || die "解压 $ARCHIVE_NAME 失败。"
  if [ ! -f "$TMP_DIR/extracted/index.html" ] || [ ! -d "$TMP_DIR/extracted/assets" ]; then
    die "压缩包内容不正确：根目录缺少 index.html 或 assets/，没有做任何修改。"
  fi
  RELEASE_VERSION=""
  if [ -f "$TMP_DIR/extracted/VERSION" ]; then
    RELEASE_VERSION="$(tr -d '\r\n' < "$TMP_DIR/extracted/VERSION")"
  fi
}

# Is <file> really an <asset name>? A missing file is answered with index.html.
asset_looks_right() {
  case "$2" in
    *.svg) grep -q '<svg' "$1" 2>/dev/null ;;
    *.png) [ "$(head -c 4 "$1" 2>/dev/null | tail -c 3)" = "PNG" ] ;;
    *) [ -s "$1" ] && ! head -c 512 "$1" | grep -qi '<!doctype\|<html' ;;
  esac
}

# Adds LEGACY_ASSETS the release lacks: from the previous openlist-web install, or else
# from the running OpenList while it still serves the built-in frontend.
add_legacy_assets() {
  local name dest
  MISSING_ASSETS=""
  # ImmortalWrt keeps OpenList's defaults, which point at https://res.oplist.org.
  [ "$INIT_LAYOUT" = "openwrt" ] || return 0
  for name in $LEGACY_ASSETS; do
    dest="$TMP_DIR/extracted/assets/$name"
    [ ! -e "$dest" ] || continue
    if [ -f "$WEB_DIR/assets/$name" ] && cp "$WEB_DIR/assets/$name" "$dest" 2>/dev/null; then
      continue
    fi
    if [ -n "$LOCAL_URL" ] && fetch_local "$LOCAL_URL/assets/$name" "$TMP_DIR/asset" \
      && asset_looks_right "$TMP_DIR/asset" "$name"; then
      mv "$TMP_DIR/asset" "$dest"
      continue
    fi
    rm -f "$TMP_DIR/asset" "$dest"
    MISSING_ASSETS="${MISSING_ASSETS:+$MISSING_ASSETS }$name"
  done
}

check_web_dir() {
  if [ -L "$WEB_DIR" ] || { [ -e "$WEB_DIR" ] && [ ! -d "$WEB_DIR" ]; }; then
    die "$WEB_DIR 已存在，但不是普通目录，请先手动处理。"
  fi
  if [ -d "$WEB_DIR" ] && [ ! -f "$WEB_DIR/index.html" ] && [ -n "$(ls -A "$WEB_DIR" 2>/dev/null)" ]; then
    die "$WEB_DIR 已存在，但看起来不是 openlist-web 前端目录（没有 index.html），请先手动处理。"
  fi
}

# The data directory usually sits on the router's flash (overlay), which can be small.
check_free_space() {
  local need avail
  need="$(du -sk "$TMP_DIR/extracted" 2>/dev/null | awk '{print $1}')" || need=""
  avail="$(df -Pk "$DATA_DIR" 2>/dev/null | awk 'END {print $4}')" || avail=""
  case "$need" in ""|*[!0-9]*) return 0 ;; esac
  case "$avail" in ""|*[!0-9]*) return 0 ;; esac
  if [ "$avail" -lt $((need + 256)) ]; then
    die "$DATA_DIR 所在分区剩余空间不足（需要约 $((need + 256)) KB，剩余 ${avail} KB），没有做任何修改。可以清理空间后重试。"
  fi
}

install_web_files() {
  local old=""
  mkdir -p "$DATA_DIR" || die "无法创建数据目录 $DATA_DIR"
  # Left over from an interrupted run.
  rm -rf "${DATA_DIR%/}/.${WEB_DIR_NAME}.new."* "${DATA_DIR%/}/.${WEB_DIR_NAME}.old."* 2>/dev/null || true
  check_free_space
  # Stage next to the target so the final rename stays on one filesystem.
  STAGE_DIR="$(mktemp -d "${DATA_DIR%/}/.${WEB_DIR_NAME}.new.XXXXXX")" \
    || die "无法在 $DATA_DIR 中创建临时目录。"
  cp -R "$TMP_DIR/extracted/." "$STAGE_DIR/" || die "复制前端文件失败（$DATA_DIR 所在分区空间可能不足），没有做任何修改。"
  chmod 0755 "$STAGE_DIR"
  chmod -R a+rX "$STAGE_DIR"

  if [ -d "$WEB_DIR" ]; then
    old="${DATA_DIR%/}/.${WEB_DIR_NAME}.old.$$"
    rm -rf "$old"
    mv "$WEB_DIR" "$old" || die "无法移走旧的前端目录 $WEB_DIR"
    OLD_WEB_DIR="$old"
    if ! mv "$STAGE_DIR" "$WEB_DIR"; then
      mv "$old" "$WEB_DIR" 2>/dev/null || true
      OLD_WEB_DIR=""
      die "无法放置新的前端文件，已恢复旧版本。"
    fi
    STAGE_DIR=""
    OLD_WEB_DIR=""
    rm -rf "$old"
  else
    mv "$STAGE_DIR" "$WEB_DIR" || die "无法放置前端文件到 $WEB_DIR"
    STAGE_DIR=""
  fi
  log "前端文件已放到 $WEB_DIR${RELEASE_VERSION:+（$RELEASE_VERSION）}"
}

# ---------------------------------------------------------------------------
# Restart
# ---------------------------------------------------------------------------

# PIDs of the running OpenList instances as procd sees them ("" when none runs). The
# instance is named "openlist" in OpenList-OpenWRT and unnamed in ImmortalWrt.
service_pid() {
  local pid=""
  if command -v ubus >/dev/null 2>&1 && command -v jsonfilter >/dev/null 2>&1; then
    pid="$(ubus call service list "{\"name\":\"$SERVICE\"}" 2>/dev/null \
      | jsonfilter -e "@.$SERVICE.instances[*].pid" 2>/dev/null)" || pid=""
  elif command -v pidof >/dev/null 2>&1; then
    pid="$(pidof openlist 2>/dev/null)" || pid=""
  fi
  printf '%s' "$pid"
}

log_has() {
  [ -f "$LOG_PATH" ] && grep -qF -- "$1" "$LOG_PATH" 2>/dev/null
}

log_started() {
  log_has "start HTTP server @" || log_has "start HTTPS server @"
}

# After OpenList logged that it started: did it fail anyway? A listener that could not
# bind is only an error ("failed to start http"); a fatal error before the last start
# line can come from the old process shutting down, so only one after it counts.
log_shows_failure() {
  [ -f "$LOG_PATH" ] || return 1
  grep -q 'failed to start http' "$LOG_PATH" 2>/dev/null && return 0
  awk '/FATA/ { f = NR } /start HTTPS? server @/ { s = NR } END { exit !(f && f > s) }' "$LOG_PATH" 2>/dev/null
}

# The init script starts a fresh log (OpenList-OpenWRT truncates it, ImmortalWrt deletes
# its run directory on stop). OpenList logs which dist directory it uses before
# "start HTTP server", and a fatal error ("FATA") when it cannot start.
# Sets HEALTH: ok, wrong (running, but not with NEW_DIST_DIR), down, or unknown.
check_openlist() {
  local i=0 started=0 before after
  HEALTH="unknown"
  if [ "$LOG_ENABLED" -eq 1 ]; then
    while :; do
      if log_started; then
        started=1
        break
      fi
      # Exited, and procd has not started it again yet.
      if log_has "FATA" && [ -z "$(service_pid)" ]; then
        HEALTH="down"
        return 0
      fi
      [ "$i" -lt "$HEALTH_WAIT" ] || break
      sleep 1
      i=$((i + 1))
    done
  elif [ "$HEALTH_WAIT" -gt 0 ]; then
    sleep 5
  fi

  # A crash shows up as no process or, after procd respawned it, a new PID.
  before="$(service_pid)"
  if [ "$HEALTH_WAIT" -gt 0 ]; then
    sleep 2
  fi
  after="$(service_pid)"
  if [ -z "$after" ] || [ "$after" != "$before" ]; then
    HEALTH="down"
    return 0
  fi
  [ "$started" -eq 1 ] || return 0
  if log_shows_failure; then
    HEALTH="down"
    return 0
  fi

  if [ -n "$NEW_DIST_DIR" ]; then
    if log_has "Using custom dist directory: $NEW_DIST_DIR"; then HEALTH="ok"; else HEALTH="wrong"; fi
  else
    if log_has "Using custom dist directory:"; then HEALTH="wrong"; else HEALTH="ok"; fi
  fi
}

# Returns 0 when OpenList was restarted and serves the expected frontend, 1 when it
# looks broken, 2 when the restart is left to the user.
restart_openlist() {
  if [ "$OPT_NO_RESTART" -eq 1 ] || [ "$ENABLED" -ne 1 ]; then
    return 2
  fi
  log "正在重启 OpenList: $INIT_SCRIPT restart"
  # Ctrl-C or a dropped SSH session between stop and start would leave OpenList stopped.
  if ! ( trap '' INT HUP QUIT; exec "$INIT_SCRIPT" restart ) >/dev/null 2>&1; then
    warn "重启失败，请手动执行: $INIT_SCRIPT restart"
    return 1
  fi
  check_openlist
  case "$HEALTH" in
    ok)
      if [ -n "$NEW_DIST_DIR" ]; then
        log "OpenList 已重启，日志确认正在使用 $NEW_DIST_DIR。"
      else
        log "OpenList 已重启，正在使用内置前端。"
      fi
      return 0
      ;;
    unknown)
      if [ "$LOG_ENABLED" -eq 1 ]; then
        log "OpenList 已重启，但在 ${HEALTH_WAIT} 秒内没有在日志 $LOG_PATH 中看到启动完成，暂时无法确认它使用的前端。"
      else
        log "OpenList 已重启（OpenList 日志已关闭，无法确认它使用的前端）。"
      fi
      return 0
      ;;
    wrong)
      if [ -n "$NEW_DIST_DIR" ]; then
        warn "OpenList 已重启，但日志 $LOG_PATH 显示它没有使用 $NEW_DIST_DIR。请检查 $INIT_SCRIPT 中带有 \"# openlist-web\" 标记的几行，以及 UCI 中是否有多个 openlist 配置段。"
      else
        warn "OpenList 已重启，但日志 $LOG_PATH 显示它仍在使用自定义前端目录。"
      fi
      return 1
      ;;
    *)
      warn "OpenList 重启后没有正常运行。查看日志: tail -n 50 $LOG_PATH 或 logread -e openlist"
      return 1
      ;;
  esac
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

show_plan() {
  local step=1 restart_text
  log "${PACKAGE_LABEL}: $INIT_SCRIPT（UCI 配置 /etc/config/${UCI_CONFIG}）"
  log "OpenList 数据目录: $DATA_DIR"
  if [ "$OPT_REVERT" -eq 0 ] && [ "$INIT_SOURCE" = "$APK_NEW" ]; then
    log "发现 openlist 软件包升级留下的 $APK_NEW（apk 不会覆盖改动过的 $INIT_SCRIPT），本次会改用它。"
  elif [ "$OPT_REVERT" -eq 0 ] && [ "$INIT_STATE" = "patchable" ] && [ -n "$CURRENT_DIST_DIR" ]; then
    log "UCI 中已设置 dist_dir，但 $INIT_SCRIPT 不再读取它（openlist 软件包升级时被覆盖了），本次会重新修改。"
  fi
  if [ "$INIT_LAYOUT" = "openwrt" ] && [ "$(uci -q get "${UCI_CONFIG}.@openlist[1]" 2>/dev/null || true)" = "openlist" ]; then
    warn "UCI 中有多个 openlist 配置段，$INIT_SCRIPT 使用的是最后一个，本脚本也只修改最后一个。"
  fi
  printf '\n即将执行:\n'
  if [ "$OPT_REVERT" -eq 0 ]; then
    if [ "$OPT_VERIFY" -eq 1 ]; then
      printf '  %d. 下载 openlist-web 并校验 SHA256: %s\n' "$step" "$ARCHIVE_URL"
    else
      printf '  %d. 下载 openlist-web（跳过 SHA256 校验）: %s\n' "$step" "$ARCHIVE_URL"
    fi
    step=$((step + 1))
    if [ -n "$INSTALLED_VERSION" ]; then
      printf '  %d. 把前端文件放到 %s（替换已安装的 %s）\n' "$step" "$WEB_DIR" "$INSTALLED_VERSION"
    else
      printf '  %d. 把前端文件放到 %s\n' "$step" "$WEB_DIR"
    fi
    step=$((step + 1))
    if [ "$INIT_SOURCE" = "$APK_NEW" ] && [ "$INIT_STATE" = "patchable" ]; then
      printf '  %d. 用 %s 替换 %s（旧文件备份到 %s），并让它读取 UCI 选项 dist_dir\n' "$step" "$APK_NEW" "$INIT_SCRIPT" "${DATA_DIR%/}/openlist.init.replaced"
      step=$((step + 1))
    elif [ "$INIT_SOURCE" = "$APK_NEW" ]; then
      printf '  %d. 用 %s 替换 %s（旧文件备份到 %s；新版已经支持 dist_dir）\n' "$step" "$APK_NEW" "$INIT_SCRIPT" "${DATA_DIR%/}/openlist.init.replaced"
      step=$((step + 1))
    elif [ "$INIT_STATE" = "patchable" ]; then
      printf '  %d. 修改 %s，让它读取 UCI 选项 dist_dir（原文件备份到 %s）\n' "$step" "$INIT_SCRIPT" "${DATA_DIR%/}/openlist.init.orig"
      step=$((step + 1))
    fi
  fi
  if [ "$CURRENT_DIST_DIR" = "$NEW_DIST_DIR" ]; then
    printf '  %d. UCI 选项 dist_dir 已经是 "%s"，不需要修改\n' "$step" "$NEW_DIST_DIR"
  elif [ -n "$NEW_DIST_DIR" ]; then
    printf "  %d. 设置 UCI: %s.%s='%s'\n" "$step" "$UCI_SECTION" "$DIST_OPTION" "$NEW_DIST_DIR"
  else
    printf '  %d. 删除 UCI 选项 %s.%s（原值 "%s"）\n' "$step" "$UCI_SECTION" "$DIST_OPTION" "$CURRENT_DIST_DIR"
  fi
  step=$((step + 1))

  if [ "$OPT_NO_RESTART" -eq 1 ]; then
    restart_text="不重启（--no-restart），完成后需要执行 $INIT_SCRIPT restart"
  elif [ "$ENABLED" -ne 1 ]; then
    restart_text="不重启：OpenList 当前没有启用（UCI enabled=0），启用后才会生效"
  else
    restart_text="重启 OpenList: $INIT_SCRIPT restart"
  fi
  printf '  %d. %s\n\n' "$step" "$restart_text"
  if [ "$OPT_NO_RESTART" -eq 1 ] && [ "$OPT_REVERT" -eq 0 ] && [ -n "$INSTALLED_VERSION" ] \
    && [ "$CURRENT_DIST_DIR" = "$WEB_DIR" ]; then
    warn "OpenList 正在使用 $WEB_DIR：只替换文件不重启的话，页面在重启前可能无法正常加载。"
  fi
}

# finish <restart status from restart_openlist>
finish() {
  local restarted="$1" manual
  manual="请执行 $INIT_SCRIPT restart"
  if [ "$ENABLED" -ne 1 ] && [ "$OPT_NO_RESTART" -eq 0 ]; then
    manual="OpenList 当前没有启用，在 LuCI（服务 → OpenList）中启用"
  fi

  if [ "$restarted" -eq 1 ]; then
    if [ "$OPT_REVERT" -eq 0 ]; then
      log "如需恢复原来的界面，可运行: sh -c \"\$(wget -qO- ${SCRIPT_URL})\" _ --revert"
    fi
    exit 1
  fi

  if [ "$OPT_REVERT" -eq 1 ]; then
    if [ "$restarted" -eq 0 ]; then
      log "完成！已切回 OpenList 内置前端，刷新浏览器即可。"
    else
      log "完成！${manual}后刷新浏览器，即可切回内置前端。"
    fi
    if [ -d "$WEB_DIR" ]; then
      log "openlist-web 的文件仍保留在 $WEB_DIR，确认不再需要后可以删除。"
    fi
    if [ -f "$APK_NEW" ]; then
      log "另外，openlist 软件包升级留下了 $APK_NEW，可以执行 mv -f $APK_NEW $INIT_SCRIPT 换用新版启动脚本。"
    fi
    return 0
  fi

  case " $MISSING_ASSETS " in
    *" logo.svg "*)
      log "提示: OpenWrt 软件包默认把网站图标和 Logo 设为 /assets/logo.svg，但没能取到这个文件。如果图标显示不出来，可以在 OpenList 的 设置 → 站点 中把它们改成 https://res.oplist.org/logo/logo.svg。"
      ;;
  esac
  if [ "$restarted" -eq 0 ]; then
    log "完成！openlist-web${RELEASE_VERSION:+ $RELEASE_VERSION} 已启用，刷新浏览器即可看到新界面。"
  else
    log "完成！${manual}后刷新浏览器，即可看到新界面。"
  fi
  log "以后再次运行本脚本即可更新；openlist 软件包升级后如果界面回到了原版，也重新运行本脚本。如需切回原版前端，加上 --revert 运行。"
}

# Last confirmation before changing anything; skipped with --yes or without a terminal.
confirm_plan() {
  if [ "$OPT_YES" -eq 1 ] || [ "$INTERACTIVE" -ne 1 ]; then
    return 0
  fi
  ask_yes_no "是否继续？" y
}

main() {
  local status=0
  parse_args "$@"
  build_download_urls
  detect_package
  choose_init_source
  read_settings
  check_dir_option
  check_permissions
  check_cdn
  TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/openlist-web-deploy.XXXXXX")" || die "无法创建临时目录。"
  open_tty

  if [ -f "$WEB_DIR/VERSION" ]; then
    INSTALLED_VERSION="$(tr -d '\r\n' < "$WEB_DIR/VERSION")"
  fi

  if [ "$OPT_REVERT" -eq 1 ]; then
    if [ -z "$CURRENT_DIST_DIR" ]; then
      log "UCI 中没有设置 dist_dir，OpenList 已经在使用内置前端，无需切换。"
      exit 0
    fi
    NEW_DIST_DIR=""
  else
    if [ "$INIT_STATE" = "unknown" ]; then
      die "无法识别 $INIT_SOURCE 的格式，没有做任何修改。$(manual_init_hint)"
    fi
    check_web_dir
    NEW_DIST_DIR="$WEB_DIR"
  fi

  show_plan
  if [ "$OPT_DRY_RUN" -eq 1 ]; then
    log "--dry-run：只做了检测，没有修改任何内容。"
    exit 0
  fi
  if ! confirm_plan; then
    die "已取消，没有做任何修改。"
  fi

  if [ "$OPT_REVERT" -eq 0 ]; then
    fetch_release
    add_legacy_assets
    install_web_files
    if [ "$INIT_STATE" = "patchable" ] || [ "$INIT_SOURCE" = "$APK_NEW" ]; then
      update_init_script
    fi
  fi
  set_uci_dist_dir
  restart_openlist || status=$?
  finish "$status"
}

main "$@"
