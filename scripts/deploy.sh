#!/usr/bin/env bash
# Switch an existing OpenList deployment to the openlist-web frontend.
#
# Asks for the directory of an OpenList that is already deployed (binary + systemd, or
# Docker/Podman), installs the openlist-web release into <data dir>/openlist-web, points
# "dist_dir" in config.json at it (after backing the file up), then restarts the
# container or service that runs this OpenList.
#
#   curl -fsSL https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy.sh | sudo bash
#
# Run with --help for non-interactive use, version pinning, mirrors and --revert.
#
# OpenList installed from an OpenWrt package (OpenList-OpenWRT, or ImmortalWrt's
# openlist) is handed off to deploy-openwrt.sh: its init script rebuilds config.json
# from UCI on every start, so editing "dist_dir" here would not survive a restart.

# ---------------------------------------------------------------------------
# OpenWrt hand-off. Keep everything up to the bash check POSIX sh: OpenWrt ships
# BusyBox ash and no bash, and under `curl ... | sh` the shell parses only this far
# before handing off. --container / --service keep the generic flow (for example
# OpenList in Docker on an OpenWrt host).
# ---------------------------------------------------------------------------

olw_openwrt_package() {
  [ -f "${OPENLIST_WEB_INIT_SCRIPT:-/etc/init.d/openlist}" ] || return 1
  command -v uci >/dev/null 2>&1 || return 1
  [ "$(uci -q get 'openlist.@openlist[0]' 2>/dev/null)" = "openlist" ]
}

# Runs deploy-openwrt.sh and exits with its status, or returns 1 when OpenList is not
# run by an OpenWrt package.
olw_openwrt_handoff() {
  olw_mirror="${GITHUB_PROXY:-}"
  olw_prev=""
  for olw_arg in "$@"; do
    case "$olw_prev" in
      -m|--mirror) olw_mirror="$olw_arg" ;;
    esac
    case "$olw_arg" in
      --container|--container=*|--service|--service=*) return 1 ;;
      --mirror=*) olw_mirror="${olw_arg#*=}" ;;
    esac
    olw_prev="$olw_arg"
  done
  olw_openwrt_package || return 1

  echo "[openlist-web] 检测到 OpenWrt 上用软件包安装的 OpenList，改用 OpenWrt 专用的 deploy-openwrt.sh。" >&2
  # Run from a checkout or a downloaded copy: use the script next to this one.
  case "$0" in
    *deploy.sh)
      if [ -f "${0%deploy.sh}deploy-openwrt.sh" ]; then
        exec sh "${0%deploy.sh}deploy-openwrt.sh" "$@"
      fi
      ;;
  esac

  olw_url="${OPENLIST_WEB_OPENWRT_SCRIPT_URL:-}"
  if [ -z "$olw_url" ]; then
    olw_url="https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy-openwrt.sh"
    while [ "${olw_mirror%/}" != "$olw_mirror" ]; do
      olw_mirror="${olw_mirror%/}"
    done
    if [ -n "$olw_mirror" ]; then
      olw_url="${olw_mirror}/${olw_url}"
    fi
  fi
  olw_tmp="$(mktemp "${TMPDIR:-/tmp}/openlist-web-openwrt.XXXXXX")" || exit 1
  # This function always exits from here on, so these traps never reach the bash flow.
  trap 'rm -f "$olw_tmp"' EXIT
  trap 'exit 129' HUP
  trap 'exit 130' INT
  trap 'exit 143' TERM
  olw_rc=0
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --retry 3 --retry-delay 1 -o "$olw_tmp" "$olw_url" || olw_rc=$?
  elif command -v wget >/dev/null 2>&1; then
    wget -q -O "$olw_tmp" "$olw_url" || olw_rc=$?
  else
    olw_rc=127
  fi
  if [ "$olw_rc" -ne 0 ] || [ ! -s "$olw_tmp" ]; then
    rm -f "$olw_tmp"
    echo "[openlist-web] 错误: 下载 $olw_url 失败。请检查网络，或使用 --mirror <加速地址> 重试。" >&2
    exit 1
  fi
  # Its prompts read /dev/tty; stdin may be the rest of this file.
  if sh "$olw_tmp" "$@" </dev/null; then olw_rc=0; else olw_rc=$?; fi
  rm -f "$olw_tmp"
  # Under `curl ... | sh` the rest of this file is still in the pipe: read it so curl
  # does not report a write error after we exit. "s" in $- means the shell reads its
  # script from stdin (not for `sh -c` or `sh file`, where stdin may stay open).
  case "$-" in
    *s*) [ -t 0 ] || cat >/dev/null 2>&1 || true ;;
  esac
  exit "$olw_rc"
}

olw_openwrt_handoff "$@"

if [ -z "${BASH_VERSION:-}" ]; then
  if olw_openwrt_package; then
    # Only reached with --container / --service, which skip the hand-off.
    echo "[openlist-web] 错误: --container / --service 用于 Docker 或 systemd 中运行的 OpenList，需要用 bash 运行此脚本，可先执行 opkg install bash（或 apk add bash）。用 openlist 软件包运行的 OpenList 不要加这两个选项。" >&2
  elif [ -f /etc/openwrt_release ]; then
    echo "[openlist-web] 错误: 没有检测到 OpenWrt 的 openlist 软件包（/etc/init.d/openlist）。用 Docker 等其他方式部署的 OpenList 需要用 bash 运行此脚本，可先执行 opkg install bash（或 apk add bash）。" >&2
  else
    echo "[openlist-web] 错误: 请用 bash 运行此脚本，例如: curl -fsSL <脚本地址> | sudo bash" >&2
  fi
  exit 1
fi

set -euo pipefail

DEFAULT_REPO="FlintyLemming/openlist-web"
SCRIPT_URL="https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy.sh"
ARCHIVE_NAME="openlist-web-dist.tar.gz"
CHECKSUM_NAME="SHA256SUMS.txt"
WEB_DIR_NAME="openlist-web"
# Data directory inside the official OpenList image.
IMAGE_DATA_DIR="/opt/openlist/data"
# Seconds to watch OpenList after the restart before calling it healthy.
HEALTH_WAIT="${OPENLIST_WEB_HEALTH_WAIT:-5}"

US=$'\037' # field separator for container listings; cannot appear in paths
NL=$'\n'
# One line per container mount: id, name, running, image, source, destination.
MOUNT_FORMAT='{{range .Mounts}}{{printf "%s\x1f%s\x1f%v\x1f%s\x1f%s\x1f%s\n" $.Id $.Name $.State.Running $.Config.Image .Source .Destination}}{{end}}'

OPT_DIR=""
OPT_DIR_SET=0
OPT_VERSION="latest"
OPT_MIRROR=""
OPT_MIRROR_SET=0
OPT_REPO="$DEFAULT_REPO"
OPT_BASE_URL=""
OPT_VERIFY=1
OPT_CONTAINER=""
OPT_SERVICE=""
OPT_NO_RESTART=0
OPT_REVERT=0
OPT_YES=0
OPT_DRY_RUN=0

TMP_DIR=""
STAGE_DIR=""
INTERACTIVE=0
ANSWER=""
CHOICE=0
RESOLVE_ERROR=""

ARCHIVE_URL=""
CHECKSUM_URL=""
RELEASE_VERSION=""

DATA_DIR=""         # physical path of the OpenList data directory (holds config.json)
CONFIG_FILE=""
WEB_DIR=""          # where the frontend is installed: $DATA_DIR/openlist-web
INSTALLED_VERSION=""
JSON_TOOL=""
CURRENT_DIST_DIR=""
NEW_DIST_DIR=""

RUNTIME=""          # container | systemd | "" (not detected)
CONTAINER_CLI=""
CONTAINER_ID=""
CONTAINER_NAME=""
CONTAINER_DATA_PATH=""
SERVICE_UNIT=""

CONTAINER_MOUNTS=""
CONTAINER_MOUNTS_LOADED=0
CONTAINER_PERMISSION_ERROR=""
CP_PATH=""
CP_LEN=0
M_CLI=()
M_ID=()
M_NAME=()
M_RUNNING=()
M_IMAGE=()
M_PATH=()
M_LEN=()
UNIT_MATCHES=()
UNIT_NAMED=()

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
  if [ -n "${STAGE_DIR:-}" ] && [ -d "$STAGE_DIR" ]; then
    rm -rf "$STAGE_DIR" 2>/dev/null || true
  fi
  if [ -n "${TMP_DIR:-}" ] && [ -d "$TMP_DIR" ]; then
    rm -rf "$TMP_DIR" 2>/dev/null || true
  fi
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

print_help() {
  cat <<EOF
openlist-web 部署脚本：把已经部署好的 OpenList 切换为 openlist-web 前端。

脚本会询问 OpenList 的部署目录，把前端文件放到 <数据目录>/openlist-web，
备份并修改 config.json 中的 "dist_dir"，然后重启运行它的 Docker 容器或 systemd 服务。
再次运行即可更新到最新版本。OpenWrt 上用 opkg / apk 安装的 OpenList（OpenList-OpenWRT
或 ImmortalWrt 的 openlist 软件包）会自动改用 deploy-openwrt.sh（用法见它的 --help）。

用法:
  curl -fsSL ${SCRIPT_URL} | sudo bash
  curl -fsSL ${SCRIPT_URL} | sudo bash -s -- [选项]
  sudo ./scripts/deploy.sh [选项]

选项:
  -d, --dir <路径>          OpenList 部署目录，不传则交互式询问。可以是包含 data/config.json
                            的目录（如 /opt/openlist），也可以是数据目录本身；Docker 部署
                            填写挂载到容器 ${IMAGE_DATA_DIR} 的宿主机目录（如 /etc/openlist）
  -v, --version <版本>      要安装的版本，如 v0.2.0（默认 latest）
  -m, --mirror <地址>       GitHub 下载加速前缀，如 https://gh-proxy.com/
                            （也可以设置 GITHUB_PROXY 环境变量）
      --container <名称>    指定运行 OpenList 的 Docker/Podman 容器（默认自动检测）
      --service <服务名>    指定运行 OpenList 的 systemd 服务（默认自动检测）
      --no-restart          只放置文件、修改配置，不重启 OpenList
      --revert              切回 OpenList 原版内置前端（清空 dist_dir 并重启）
  -y, --yes                 不询问确认，直接执行
      --dry-run             只检测并显示将要执行的操作，不做任何修改
  -r, --repo <owner/repo>   下载 Release 的 GitHub 仓库（默认 ${DEFAULT_REPO}）
      --base-url <地址>     改为从 <地址>/${ARCHIVE_NAME} 和 <地址>/${CHECKSUM_NAME} 下载
      --no-verify           跳过 SHA256 校验（不推荐）
  -h, --help                显示本帮助

示例:
  # 交互式部署（推荐）
  curl -fsSL ${SCRIPT_URL} | sudo bash

  # 非交互：二进制部署在 /opt/openlist
  curl -fsSL ${SCRIPT_URL} | sudo bash -s -- --dir /opt/openlist --yes

  # 非交互：Docker 部署，数据目录挂载自 /etc/openlist，并使用下载加速
  curl -fsSL ${SCRIPT_URL} | sudo bash -s -- --dir /etc/openlist --mirror https://gh-proxy.com/ --yes

  # 切回原版前端
  curl -fsSL ${SCRIPT_URL} | sudo bash -s -- --revert --dir /opt/openlist
EOF
}

parse_args() {
  while [ "$#" -gt 0 ]; do
    case "$1" in
      -d|--dir)
        [ "$#" -ge 2 ] || die "选项 $1 需要一个值。"
        OPT_DIR="$2"; OPT_DIR_SET=1; shift 2 ;;
      --dir=*)
        OPT_DIR="${1#*=}"; OPT_DIR_SET=1; shift ;;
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
      --container)
        [ "$#" -ge 2 ] || die "选项 $1 需要一个值。"
        OPT_CONTAINER="$2"; shift 2 ;;
      --container=*)
        OPT_CONTAINER="${1#*=}"; shift ;;
      --service)
        [ "$#" -ge 2 ] || die "选项 $1 需要一个值。"
        OPT_SERVICE="$2"; shift 2 ;;
      --service=*)
        OPT_SERVICE="${1#*=}"; shift ;;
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
      --no-verify) OPT_VERIFY=0; shift ;;
      --no-restart) OPT_NO_RESTART=1; shift ;;
      --revert) OPT_REVERT=1; shift ;;
      -y|--yes) OPT_YES=1; shift ;;
      --dry-run) OPT_DRY_RUN=1; shift ;;
      -h|--help) print_help; exit 0 ;;
      -*) die "未知选项: $1（使用 --help 查看用法）" ;;
      *) die "无法识别的参数: $1（部署目录请用 --dir 指定，使用 --help 查看用法）" ;;
    esac
  done

  if [ -n "$OPT_CONTAINER" ] && [ -n "$OPT_SERVICE" ]; then
    die "--container 和 --service 只能指定一个。"
  fi
}

strip_trailing_slashes() {
  local s="$1"
  while [ "$s" != "/" ] && [ "${s%/}" != "$s" ]; do
    s="${s%/}"
  done
  printf '%s' "$s"
}

# Physical absolute path of an existing directory (no GNU realpath needed).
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
        s="${s:1:${#s}-2}"
      fi
      ;;
  esac
  printf '%s' "$s"
}

# ---------------------------------------------------------------------------
# Prompts. They read the terminal, not stdin: under `curl ... | bash` stdin is this
# script. OPENLIST_WEB_TTY points them at another file (the tests use it).
# ---------------------------------------------------------------------------

open_tty() {
  local tty="${OPENLIST_WEB_TTY:-/dev/tty}"
  if { exec 3<"$tty"; } 2>/dev/null; then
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

# choose <question> <option>...: sets CHOICE to the 0-based index the user picked.
choose() {
  local question="$1" i=1 opt
  shift
  for opt in "$@"; do
    printf '  %d) %s\n' "$i" "$opt" >&2
    i=$((i + 1))
  done
  while :; do
    ask "$question" "1"
    case "$ANSWER" in
      ''|*[!0-9]*) ;;
      *)
        if [ "$ANSWER" -ge 1 ] && [ "$ANSWER" -le "$#" ]; then
          CHOICE=$((10#$ANSWER - 1))
          return 0
        fi
        ;;
    esac
    warn "请输入 1 到 $# 之间的编号。"
  done
}

# ---------------------------------------------------------------------------
# Locating the OpenList deployment
# ---------------------------------------------------------------------------

# resolve_openlist_dir <path>: sets DATA_DIR, CONFIG_FILE and WEB_DIR, or sets
# RESOLVE_ERROR and fails.
resolve_openlist_dir() {
  local input="$1" dir=""
  case "$input" in
    "~") input="${HOME:-}" ;;
    "~/"*) input="${HOME:-}/${input#"~/"}" ;;
  esac
  # Accept the path of config.json itself.
  if [ -f "$input" ] && [ "${input##*/}" = "config.json" ]; then
    case "$input" in
      */*) input="${input%/*}" ;;
      *) input="." ;;
    esac
    input="${input:-/}"
  fi
  if [ ! -d "$input" ]; then
    RESOLVE_ERROR="目录不存在: $input"
    return 1
  fi
  if ! dir="$(phys_dir "$input")"; then
    RESOLVE_ERROR="无法进入目录: $input"
    return 1
  fi
  if [ "$dir" = "/" ]; then
    dir=""
  fi

  if [ -f "$dir/data/config.json" ]; then
    DATA_DIR="$dir/data"
  elif [ -f "$dir/config.json" ]; then
    DATA_DIR="${dir:-/}"
  else
    RESOLVE_ERROR="${dir:-/} 下没有找到 config.json 或 data/config.json。请填写 OpenList 的部署目录（如 /opt/openlist）；Docker 部署请填写挂载到容器 ${IMAGE_DATA_DIR} 的宿主机目录。另外，OpenList 需要至少启动过一次才会生成 config.json。"
    return 1
  fi
  CONFIG_FILE="${DATA_DIR%/}/config.json"
  WEB_DIR="${DATA_DIR%/}/${WEB_DIR_NAME}"
}

# Best guess for the directory prompt's default answer; sets SUGGESTION.
SUGGESTION=""
suggest_openlist_dir() {
  local cli id name running image src dst wd stopped=""
  SUGGESTION=""
  load_container_mounts
  while IFS="$US" read -r cli id name running image src dst; do
    [ -n "$id" ] || continue
    src="$(strip_trailing_slashes "$src")"
    if [ "$(strip_trailing_slashes "$dst")" = "$IMAGE_DATA_DIR" ] && [ -f "$src/config.json" ]; then
      if [ "$running" = "true" ]; then
        SUGGESTION="$src"
        return 0
      fi
      stopped="${stopped:-$src}"
    fi
  done <<<"$CONTAINER_MOUNTS"
  if [ -n "$stopped" ]; then
    SUGGESTION="$stopped"
    return 0
  fi

  if command -v systemctl >/dev/null 2>&1; then
    wd="$(systemctl show -p WorkingDirectory --value openlist.service 2>/dev/null || true)"
    if [ -n "$wd" ] && [ -f "$wd/data/config.json" ]; then
      SUGGESTION="$wd"
      return 0
    fi
  fi
  # Default location of the official install script.
  if [ -f /opt/openlist/data/config.json ]; then
    SUGGESTION="/opt/openlist"
  elif [ -f "$PWD/data/config.json" ] || [ -f "$PWD/config.json" ]; then
    SUGGESTION="$PWD"
  fi
}

select_openlist_dir() {
  local attempt
  if [ "$OPT_DIR_SET" -eq 1 ]; then
    [ -n "$OPT_DIR" ] || die "--dir 不能为空。"
    resolve_openlist_dir "$OPT_DIR" || die "$RESOLVE_ERROR"
    return 0
  fi
  if [ "$INTERACTIVE" -ne 1 ]; then
    die "当前无法交互输入，请用 --dir 指定 OpenList 的部署目录，例如: curl -fsSL ${SCRIPT_URL} | sudo bash -s -- --dir /opt/openlist"
  fi

  suggest_openlist_dir
  cat >&2 <<EOF
请输入现有 OpenList 的部署目录:
  - 二进制 / 一键脚本安装：程序所在目录，如 /opt/openlist（里面有 data/config.json）
  - Docker 部署：挂载到容器 ${IMAGE_DATA_DIR} 的宿主机目录，如 /etc/openlist
EOF
  for attempt in 1 2 3 4 5; do
    ask "OpenList 部署目录" "$SUGGESTION"
    if [ -z "$ANSWER" ]; then
      warn "目录不能为空。"
    elif resolve_openlist_dir "$ANSWER"; then
      return 0
    else
      warn "$RESOLVE_ERROR"
    fi
  done
  die "多次输入无效，已退出。"
}

check_permissions() {
  local problem=""
  if [ ! -w "$CONFIG_FILE" ]; then
    problem="$CONFIG_FILE"
  elif [ ! -w "$DATA_DIR" ]; then
    problem="$DATA_DIR"
  fi
  [ -n "$problem" ] || return 0
  if [ "$OPT_DRY_RUN" -eq 1 ]; then
    warn "当前用户没有写入 $problem 的权限，实际部署时请使用 sudo 运行。"
  else
    die "当前用户没有写入 $problem 的权限，请使用 sudo 运行（例如 curl -fsSL ${SCRIPT_URL} | sudo bash）。"
  fi
}

# ---------------------------------------------------------------------------
# Finding the container or service that runs this OpenList
# ---------------------------------------------------------------------------

# Collects the mounts of all Docker/Podman containers into CONTAINER_MOUNTS.
load_container_mounts() {
  local cli ids out err line
  if [ "$CONTAINER_MOUNTS_LOADED" -eq 1 ]; then
    return 0
  fi
  CONTAINER_MOUNTS_LOADED=1
  for cli in docker podman; do
    command -v "$cli" >/dev/null 2>&1 || continue
    if ! ids="$("$cli" ps -aq 2>"$TMP_DIR/container.err")"; then
      err="$(head -n 1 "$TMP_DIR/container.err" 2>/dev/null || true)"
      case "$err" in
        *[Pp]ermission\ denied*) CONTAINER_PERMISSION_ERROR="$cli: $err" ;;
      esac
      continue
    fi
    [ -n "$ids" ] || continue
    # A container removed in the meantime makes inspect fail; keep the rest of its output.
    # shellcheck disable=SC2086 # one argument per container id
    out="$("$cli" inspect --format "$MOUNT_FORMAT" $ids 2>/dev/null)" || true
    while IFS= read -r line; do
      [ -n "$line" ] || continue
      CONTAINER_MOUNTS="${CONTAINER_MOUNTS}${cli}${US}${line}${NL}"
    done <<<"$out"
  done
}

# container_path_for <source> <destination>: when that mount contains DATA_DIR, sets
# CP_PATH (DATA_DIR as seen inside the container) and CP_LEN (how specific the mount is).
container_path_for() {
  local src dst rel
  src="$(strip_trailing_slashes "$1")"
  dst="$(strip_trailing_slashes "$2")"
  if [ -z "$src" ] || [ -z "$dst" ]; then
    return 1
  fi
  if [ -d "$src" ]; then
    src="$(phys_dir "$src")" || return 1
  fi
  if [ "$src" = "$DATA_DIR" ]; then
    rel=""
  elif [ "$src" = "/" ]; then
    rel="$DATA_DIR"
  else
    case "$DATA_DIR" in
      "$src"/*) rel="${DATA_DIR#"$src"}" ;;
      *) return 1 ;;
    esac
  fi
  if [ "$dst" = "/" ]; then
    CP_PATH="${rel:-/}"
  else
    CP_PATH="$dst$rel"
  fi
  CP_LEN="${#src}"
}

# Fills the M_* arrays with the containers that can see DATA_DIR.
find_containers() {
  local cli id name running image src dst i n
  M_CLI=(); M_ID=(); M_NAME=(); M_RUNNING=(); M_IMAGE=(); M_PATH=(); M_LEN=()
  load_container_mounts
  while IFS="$US" read -r cli id name running image src dst; do
    [ -n "$id" ] || continue
    container_path_for "$src" "$dst" || continue
    n=${#M_ID[@]}
    i=0
    while [ "$i" -lt "$n" ] && [ "${M_ID[$i]}" != "$id" ]; do
      i=$((i + 1))
    done
    # Several mounts of one container may contain DATA_DIR; keep the most specific.
    if [ "$i" -lt "$n" ] && [ "${M_LEN[$i]}" -ge "$CP_LEN" ]; then
      continue
    fi
    M_CLI[$i]="$cli"
    M_ID[$i]="$id"
    M_NAME[$i]="${name#/}"
    M_RUNNING[$i]="$running"
    M_IMAGE[$i]="$image"
    M_PATH[$i]="$CP_PATH"
    M_LEN[$i]="$CP_LEN"
  done <<<"$CONTAINER_MOUNTS"
}

# An OpenList image, or the official image's data path (covers retagged images).
is_openlist_container() {
  case "${M_IMAGE[$1]}" in
    *[Oo][Pp][Ee][Nn][Ll][Ii][Ss][Tt]*) return 0 ;;
  esac
  [ "${M_PATH[$1]}" = "$IMAGE_DATA_DIR" ]
}

container_label() {
  local state="已停止"
  if [ "${M_RUNNING[$1]}" = "true" ]; then
    state="运行中"
  fi
  printf '%s（镜像 %s，%s）' "${M_NAME[$1]}" "${M_IMAGE[$1]}" "$state"
}

use_container() {
  RUNTIME="container"
  CONTAINER_CLI="${M_CLI[$1]}"
  CONTAINER_ID="${M_ID[$1]}"
  CONTAINER_NAME="${M_NAME[$1]}"
  CONTAINER_DATA_PATH="${M_PATH[$1]}"
}

use_service() {
  RUNTIME="systemd"
  SERVICE_UNIT="$1"
}

# Does `openlist server` started with these argv tokens use CONFIG_FILE? Mirrors how
# OpenList resolves --data, --config and --force-bin-dir against its working directory.
exec_uses_config() {
  local wd="$1" bin="$2" argv="$3" tok next="" data="data" config="" force_bin=0 has_server=0 base
  local -a toks
  read -r -a toks <<<"$argv"
  [ "${#toks[@]}" -gt 0 ] || return 1
  for tok in "${toks[@]}"; do
    if [ -n "$next" ]; then
      if [ "$next" = "data" ]; then data="$tok"; else config="$tok"; fi
      next=""
      continue
    fi
    case "$tok" in
      server) has_server=1 ;;
      --data) next="data" ;;
      --data=*) data="${tok#--data=}" ;;
      --config) next="config" ;;
      --config=*) config="${tok#--config=}" ;;
      --force-bin-dir|--force-bin-dir=true) force_bin=1 ;;
    esac
  done
  [ "$has_server" -eq 1 ] || return 1

  case "$wd" in
    /*) ;;
    *) wd="/" ;; # systemd starts system services in / unless WorkingDirectory= is set
  esac
  if [ "$force_bin" -eq 1 ]; then
    base="${bin%/*}"
  else
    base="$wd"
  fi
  case "$data" in
    /*) ;;
    *) data="${base%/}/$data" ;;
  esac
  if [ -z "$config" ]; then
    config="${data%/}/config.json"
  else
    case "$config" in
      /*) ;;
      *) config="${wd%/}/$config" ;;
    esac
  fi
  [ "$config" -ef "$CONFIG_FILE" ]
}

# check_unit <id> <WorkingDirectory> <ExecStart lines>
check_unit() {
  local id="$1" wd="$2" execs="$3" line bin argv
  [ -n "$id" ] || return 0
  wd="${wd#[-!]}"
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    bin="${line#*path=}"
    bin="${bin%% ; *}"
    argv="${line#*argv\[\]=}"
    argv="${argv%% ; *}"
    if exec_uses_config "$wd" "$bin" "$argv"; then
      UNIT_MATCHES+=("$id")
      return 0
    fi
  done <<<"$execs"
  case "$id" in
    *[Oo][Pp][Ee][Nn][Ll][Ii][Ss][Tt]*) UNIT_NAMED+=("$id") ;;
  esac
}

# Fills UNIT_MATCHES (services that run OpenList with CONFIG_FILE) and UNIT_NAMED (other
# services with "openlist" in their name).
find_systemd_units() {
  local out line id="" wd="" execs=""
  UNIT_MATCHES=()
  UNIT_NAMED=()
  command -v systemctl >/dev/null 2>&1 || return 0
  out="$(systemctl show --no-pager -p Id -p ExecStart -p WorkingDirectory '*.service' 2>/dev/null)" || return 0
  while IFS= read -r line; do
    case "$line" in
      Id=*) id="${line#Id=}" ;;
      WorkingDirectory=*) wd="${line#WorkingDirectory=}" ;;
      ExecStart=*) execs="${execs}${line#ExecStart=}${NL}" ;;
      "")
        check_unit "$id" "$wd" "$execs"
        id=""; wd=""; execs=""
        ;;
    esac
  done <<<"$out"
  check_unit "$id" "$wd" "$execs"
}

pick_container() {
  local i n cand=() running=() labels=() names=""
  n=${#M_ID[@]}

  if [ -n "$OPT_CONTAINER" ]; then
    i=0
    while [ "$i" -lt "$n" ]; do
      if [ "${M_NAME[$i]}" = "$OPT_CONTAINER" ] || [ "${M_ID[$i]}" = "$OPT_CONTAINER" ] \
        || { [ "${#OPT_CONTAINER}" -ge 12 ] && [ "${M_ID[$i]#"$OPT_CONTAINER"}" != "${M_ID[$i]}" ]; }; then
        use_container "$i"
        return 0
      fi
      i=$((i + 1))
    done
    if [ -n "$CONTAINER_PERMISSION_ERROR" ]; then
      die "无法访问容器运行时（$CONTAINER_PERMISSION_ERROR），请使用 sudo 运行。"
    fi
    die "没有找到挂载了 $DATA_DIR 的容器 $OPT_CONTAINER。请确认容器名称，并确认该目录挂载进了容器。"
  fi

  i=0
  while [ "$i" -lt "$n" ]; do
    if is_openlist_container "$i"; then
      cand+=("$i")
    fi
    i=$((i + 1))
  done
  [ "${#cand[@]}" -gt 0 ] || return 1

  if [ "${#cand[@]}" -gt 1 ]; then
    for i in "${cand[@]}"; do
      if [ "${M_RUNNING[$i]}" = "true" ]; then
        running+=("$i")
      fi
    done
    if [ "${#running[@]}" -eq 1 ]; then
      cand=("${running[@]}")
    fi
  fi
  if [ "${#cand[@]}" -eq 1 ]; then
    use_container "${cand[0]}"
    return 0
  fi

  for i in "${cand[@]}"; do
    labels+=("$(container_label "$i")")
    names="${names:+$names、}${M_NAME[$i]}"
  done
  if [ "$INTERACTIVE" -eq 1 ]; then
    log "有多个容器挂载了 $DATA_DIR:"
    choose "请选择运行 OpenList 的容器" "${labels[@]}"
    use_container "${cand[$CHOICE]}"
    return 0
  fi
  die "有多个容器挂载了 $DATA_DIR（${names}），请用 --container 指定运行 OpenList 的容器。"
}

pick_service() {
  local unit names=""
  if [ "${#UNIT_MATCHES[@]}" -eq 1 ]; then
    use_service "${UNIT_MATCHES[0]}"
    return 0
  fi
  if [ "${#UNIT_MATCHES[@]}" -gt 1 ]; then
    if [ "$INTERACTIVE" -eq 1 ]; then
      log "有多个 systemd 服务使用了 $CONFIG_FILE:"
      choose "请选择要重启的服务" "${UNIT_MATCHES[@]}"
      use_service "${UNIT_MATCHES[$CHOICE]}"
      return 0
    fi
    for unit in "${UNIT_MATCHES[@]}"; do
      names="${names:+$names、}$unit"
    done
    die "有多个 systemd 服务使用了 $CONFIG_FILE（${names}），请用 --service 指定要重启的服务。"
  fi
  return 1
}

detect_runtime() {
  local state
  if [ -n "$OPT_SERVICE" ]; then
    command -v systemctl >/dev/null 2>&1 || die "没有找到 systemctl，无法使用 --service。"
    state="$(systemctl show -p LoadState --value "$OPT_SERVICE" 2>/dev/null || true)"
    if [ "$state" = "not-found" ]; then
      die "systemd 服务不存在: $OPT_SERVICE"
    fi
    use_service "$OPT_SERVICE"
    return 0
  fi

  find_containers
  if pick_container; then
    return 0
  fi

  find_systemd_units
  if pick_service; then
    return 0
  fi

  # Without access to Docker we cannot tell whether OpenList runs in a container, and
  # a host path in "dist_dir" would stop a containerised OpenList from starting.
  if [ -n "$CONTAINER_PERMISSION_ERROR" ]; then
    die "无法访问容器运行时（$CONTAINER_PERMISSION_ERROR）。如果 OpenList 运行在 Docker 中，脚本需要读取容器配置，请使用 sudo 运行。"
  fi

  if [ "${#UNIT_NAMED[@]}" -eq 1 ] && [ "$INTERACTIVE" -eq 1 ] && [ "$OPT_YES" -eq 0 ] && [ "$OPT_NO_RESTART" -eq 0 ]; then
    if ask_yes_no "找到 systemd 服务 ${UNIT_NAMED[0]}，但无法确认它使用的是 $CONFIG_FILE。部署完成后要重启这个服务吗？" n; then
      use_service "${UNIT_NAMED[0]}"
    fi
  fi
}

cli_label() {
  case "$CONTAINER_CLI" in
    docker) printf 'Docker' ;;
    podman) printf 'Podman' ;;
    *) printf '%s' "$CONTAINER_CLI" ;;
  esac
}

describe_runtime() {
  case "$RUNTIME" in
    container) printf '%s 容器 %s（数据目录在容器内为 %s）' "$(cli_label)" "$CONTAINER_NAME" "$CONTAINER_DATA_PATH" ;;
    systemd) printf 'systemd 服务 %s' "$SERVICE_UNIT" ;;
    *) printf '未检测到（没有找到使用该目录的 Docker 容器或 systemd 服务）' ;;
  esac
}

restart_command() {
  case "$RUNTIME" in
    container) printf '%s restart %s' "$CONTAINER_CLI" "$CONTAINER_NAME" ;;
    systemd) printf 'systemctl restart %s' "$SERVICE_UNIT" ;;
  esac
}

# ---------------------------------------------------------------------------
# config.json
# ---------------------------------------------------------------------------

detect_json_tool() {
  if command -v jq >/dev/null 2>&1; then
    JSON_TOOL="jq"
  elif command -v python3 >/dev/null 2>&1; then
    JSON_TOOL="python3"
  elif command -v node >/dev/null 2>&1; then
    JSON_TOOL="node"
  else
    # OpenList writes config.json with one key per line, which awk can edit safely.
    JSON_TOOL="awk"
  fi
}

# json_read_dist_dir <file>: prints "dist_dir" ("" when unset); fails on invalid JSON.
json_read_dist_dir() {
  local file="$1"
  case "$JSON_TOOL" in
    jq)
      jq -r 'if type == "object" then (.dist_dir // "") else error("not an object") end' "$file" 2>/dev/null
      ;;
    python3)
      python3 -I -c '
import json, sys
with open(sys.argv[1], encoding="utf-8") as f:
    data = json.load(f)
if not isinstance(data, dict):
    sys.exit(1)
value = data.get("dist_dir") or ""
print(value if isinstance(value, str) else json.dumps(value))
' "$file" 2>/dev/null
      ;;
    node)
      node -e '
const data = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
if (data === null || typeof data !== "object" || Array.isArray(data)) process.exit(1);
const value = data.dist_dir || "";
console.log(typeof value === "string" ? value : JSON.stringify(value));
' -- "$file" 2>/dev/null
      ;;
    awk)
      awk '
        NR == 1 && $0 !~ /^[ \t]*\{/ { bad = 1 }
        /^[ \t]*"dist_dir"[ \t]*:/ { n++; line = $0 }
        END {
          if (bad || n > 1) exit 1
          if (n == 0) { print ""; exit 0 }
          if (!match(line, /"dist_dir"[ \t]*:[ \t]*"[^"\\]*"/)) exit 1
          value = substr(line, RSTART, RLENGTH)
          sub(/^"dist_dir"[ \t]*:[ \t]*"/, "", value)
          sub(/"$/, "", value)
          print value
        }
      ' "$file"
      ;;
  esac
}

# json_write_dist_dir <src> <dst> <value>
json_write_dist_dir() {
  local src="$1" dst="$2" value="$3" escaped
  case "$JSON_TOOL" in
    jq)
      jq --arg v "$value" '.dist_dir = $v' "$src" > "$dst"
      ;;
    python3)
      python3 -I -c '
import json, sys
src, dst, value = sys.argv[1:4]
with open(src, encoding="utf-8") as f:
    data = json.load(f)
data["dist_dir"] = value
with open(dst, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
    f.write("\n")
' "$src" "$dst" "$value"
      ;;
    node)
      node -e '
const fs = require("fs");
const [src, dst, value] = process.argv.slice(1);
const data = JSON.parse(fs.readFileSync(src, "utf8"));
data.dist_dir = value;
fs.writeFileSync(dst, JSON.stringify(data, null, 2) + "\n");
' -- "$src" "$dst" "$value"
      ;;
    awk)
      case "$value" in
        *"$NL"*) return 1 ;;
      esac
      escaped="${value//\\/\\\\}"
      escaped="${escaped//\"/\\\"}"
      # ENVIRON keeps awk from interpreting backslashes in the value.
      DIST_DIR_JSON="$escaped" awk '
        BEGIN { value = ENVIRON["DIST_DIR_JSON"] }
        !done && /^[ \t]*"dist_dir"[ \t]*:[ \t]*"[^"\\]*"/ {
          match($0, /^[ \t]*/)
          indent = substr($0, 1, RLENGTH)
          match($0, /"dist_dir"[ \t]*:[ \t]*"[^"\\]*"/)
          print indent "\"dist_dir\": \"" value "\"" substr($0, RSTART + RLENGTH)
          done = 1
          next
        }
        { print }
        END { if (!done) exit 1 }
      ' "$src" > "$dst"
      ;;
  esac
}

read_current_dist_dir() {
  if ! CURRENT_DIST_DIR="$(json_read_dist_dir "$CONFIG_FILE")"; then
    if [ "$JSON_TOOL" = "awk" ]; then
      die "无法解析 $CONFIG_FILE。系统中没有 jq、python3 或 node，只能处理 OpenList 自动生成的 JSON 格式；请安装 jq 后重试，或手动修改 \"dist_dir\"。"
    fi
    die "$CONFIG_FILE 不是有效的 JSON 对象。"
  fi
}

update_config() {
  local value="$1" ts backup suffix=1 tmp="$TMP_DIR/config.json" check=""
  if [ "$CURRENT_DIST_DIR" = "$value" ]; then
    log "config.json 中的 \"dist_dir\" 已经是 \"$value\"，无需修改。"
    return 0
  fi

  if ! json_write_dist_dir "$CONFIG_FILE" "$tmp" "$value" \
    || ! check="$(json_read_dist_dir "$tmp")" || [ "$check" != "$value" ]; then
    die "生成新的 config.json 失败，原文件没有改动。请手动把 \"dist_dir\" 设为 \"$value\"。"
  fi

  ts="$(date +%Y%m%d%H%M%S)"
  backup="${CONFIG_FILE}.bak.${ts}"
  while [ -e "$backup" ]; do
    backup="${CONFIG_FILE}.bak.${ts}.${suffix}"
    suffix=$((suffix + 1))
  done
  cp -p "$CONFIG_FILE" "$backup" 2>/dev/null || cp "$CONFIG_FILE" "$backup" || die "无法备份 $CONFIG_FILE"

  # Rewrite in place so owner, mode and inode survive: OpenList rewrites this file on
  # every start (a root-owned replacement would break non-root containers), and some
  # Docker setups bind-mount the file itself.
  if ! cat "$tmp" > "$CONFIG_FILE"; then
    cat "$backup" > "$CONFIG_FILE" 2>/dev/null || true
    die "写入 $CONFIG_FILE 失败，已尝试从备份 $backup 恢复。"
  fi
  log "已修改 config.json: \"dist_dir\": \"$value\"（原文件备份为 $backup）"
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

download_file() {
  local url="$1" dest="$2"
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --retry 3 --retry-delay 1 -o "$dest" "$url"
  elif command -v wget >/dev/null 2>&1; then
    wget -qO "$dest" "$url"
  else
    die "没有找到 curl 或 wget，请先安装其中之一。"
  fi
}

compute_sha256() {
  local file="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$file" | awk '{print $1}' | tr 'A-F' 'a-f'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$file" | awk '{print $1}' | tr 'A-F' 'a-f'
  elif command -v openssl >/dev/null 2>&1; then
    openssl dgst -sha256 "$file" | awk '{print $NF}' | tr 'A-F' 'a-f'
  else
    die "没有找到 SHA256 工具（sha256sum、shasum 或 openssl）。可以安装其中之一，或使用 --no-verify 跳过校验。"
  fi
}

extract_expected_sha256() {
  local sums_file="$1" asset_name="$2" line="" hash="" file=""
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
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

check_web_dir() {
  if [ -L "$WEB_DIR" ] || { [ -e "$WEB_DIR" ] && [ ! -d "$WEB_DIR" ]; }; then
    die "$WEB_DIR 已存在，但不是普通目录，请先手动处理。"
  fi
  if [ -d "$WEB_DIR" ] && [ ! -f "$WEB_DIR/index.html" ] && [ -n "$(ls -A "$WEB_DIR" 2>/dev/null)" ]; then
    die "$WEB_DIR 已存在，但看起来不是 openlist-web 前端目录（没有 index.html），请先手动处理。"
  fi
}

# Gives the installed files the data directory's owner when running as root, so they
# look like the rest of OpenList's data (e.g. UID 1001 in the official image).
match_data_dir_owner() {
  local owner=""
  [ "$(id -u)" -eq 0 ] || return 0
  owner="$(stat -c '%u:%g' "$DATA_DIR" 2>/dev/null || stat -f '%u:%g' "$DATA_DIR" 2>/dev/null || true)"
  if [ -n "$owner" ]; then
    chown -R "$owner" "$1" 2>/dev/null || true
  fi
}

install_web_files() {
  local old=""
  # Stage next to the target: same filesystem for the final rename, and the files pick
  # up the directory's SELinux label instead of the temp directory's.
  STAGE_DIR="$(mktemp -d "${DATA_DIR%/}/.${WEB_DIR_NAME}.new.XXXXXX")"
  cp -R "$TMP_DIR/extracted/." "$STAGE_DIR/"
  chmod 0755 "$STAGE_DIR"
  chmod -R a+rX "$STAGE_DIR"
  match_data_dir_owner "$STAGE_DIR"

  if [ -d "$WEB_DIR" ]; then
    old="${DATA_DIR%/}/.${WEB_DIR_NAME}.old.$$"
    rm -rf "$old"
    mv "$WEB_DIR" "$old" || die "无法移走旧的前端目录 $WEB_DIR"
    if ! mv "$STAGE_DIR" "$WEB_DIR"; then
      mv "$old" "$WEB_DIR" 2>/dev/null || true
      die "无法放置新的前端文件，已恢复旧版本。"
    fi
    STAGE_DIR=""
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

container_state() {
  "$CONTAINER_CLI" inspect --format '{{.State.Running}}|{{.State.Restarting}}|{{.RestartCount}}' "$CONTAINER_ID" 2>/dev/null || true
}

restart_container() {
  local before after
  log "正在重启容器: $(restart_command)"
  if ! "$CONTAINER_CLI" restart "$CONTAINER_ID" >/dev/null; then
    die "重启容器失败，请手动执行: $(restart_command)"
  fi
  before="$(container_state)"
  sleep "$HEALTH_WAIT"
  after="$(container_state)"
  # A crash shows up as a stopped container or, with a restart policy, a new restart.
  if [ -n "$after" ] && { [ "${after%%|*}" != "true" ] || [ "$after" != "$before" ]; }; then
    warn "容器 $CONTAINER_NAME 重启后没有正常运行。查看日志: $CONTAINER_CLI logs --tail 50 $CONTAINER_NAME"
    return 1
  fi
  log "容器 $CONTAINER_NAME 已重启。"
}

restart_service() {
  local before after
  log "正在重启服务: $(restart_command)"
  if ! systemctl restart "$SERVICE_UNIT"; then
    die "重启服务失败，请手动执行: $(restart_command)"
  fi
  before="$(systemctl show -p NRestarts --value "$SERVICE_UNIT" 2>/dev/null || true)"
  sleep "$HEALTH_WAIT"
  after="$(systemctl show -p NRestarts --value "$SERVICE_UNIT" 2>/dev/null || true)"
  if ! systemctl is-active --quiet "$SERVICE_UNIT" || [ "$after" != "$before" ]; then
    warn "服务 $SERVICE_UNIT 重启后没有正常运行。查看日志: journalctl -u $SERVICE_UNIT -n 50 --no-pager"
    return 1
  fi
  log "服务 $SERVICE_UNIT 已重启。"
}

# Returns 0 when OpenList was restarted and looks healthy, 1 when it looks broken,
# 2 when the restart is left to the user.
restart_openlist() {
  if [ "$OPT_NO_RESTART" -eq 1 ]; then
    return 2
  fi
  case "$RUNTIME" in
    container) restart_container ;;
    systemd) restart_service ;;
    *) return 2 ;;
  esac
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

show_plan() {
  local step=1 restart_text
  log "配置文件: $CONFIG_FILE"
  log "运行方式: $(describe_runtime)"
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
  fi
  if [ "$CURRENT_DIST_DIR" = "$NEW_DIST_DIR" ]; then
    printf '  %d. config.json 中的 "dist_dir" 已经是 "%s"，不需要修改\n' "$step" "$NEW_DIST_DIR"
  else
    printf '  %d. 备份 config.json，把 "dist_dir" 从 "%s" 改为 "%s"\n' "$step" "$CURRENT_DIST_DIR" "$NEW_DIST_DIR"
  fi
  step=$((step + 1))

  if [ "$OPT_NO_RESTART" -eq 1 ]; then
    restart_text="不重启（--no-restart），完成后需要手动重启 OpenList"
  elif [ -n "$RUNTIME" ]; then
    restart_text="重启 OpenList: $(restart_command)"
  else
    restart_text="未检测到运行方式，完成后需要手动重启 OpenList"
  fi
  printf '  %d. %s\n\n' "$step" "$restart_text"
}

# finish <restart status from restart_openlist>
finish() {
  local restarted="$1" manual="请手动重启 OpenList"
  if [ "$restarted" -eq 1 ]; then
    if [ "$OPT_REVERT" -eq 0 ]; then
      log "如需恢复原来的界面，可运行: curl -fsSL ${SCRIPT_URL} | sudo bash -s -- --revert --dir ${DATA_DIR}"
    fi
    exit 1
  fi
  if [ -n "$RUNTIME" ]; then
    manual="请手动执行 $(restart_command)"
  fi

  if [ "$OPT_REVERT" -eq 1 ]; then
    if [ "$restarted" -eq 0 ]; then
      log "完成！已切回 OpenList 内置前端，刷新浏览器即可。"
    else
      log "完成！${manual} 后刷新浏览器，即可切回内置前端。"
    fi
    if [ -d "$WEB_DIR" ]; then
      log "openlist-web 的文件仍保留在 $WEB_DIR，确认不再需要后可以删除。"
    fi
    return 0
  fi

  if [ "$restarted" -eq 0 ]; then
    log "完成！openlist-web${RELEASE_VERSION:+ $RELEASE_VERSION} 已启用，刷新浏览器即可看到新界面。"
  else
    log "完成！${manual} 后刷新浏览器，即可看到新界面。"
  fi
  log "以后再次运行本脚本即可更新；如需切回原版前端，加上 --revert 运行。"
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
  TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/openlist-web-deploy.XXXXXX")"
  open_tty

  select_openlist_dir
  log "OpenList 数据目录: $DATA_DIR"
  check_permissions
  detect_json_tool
  read_current_dist_dir
  if [ -f "$WEB_DIR/VERSION" ]; then
    INSTALLED_VERSION="$(tr -d '\r\n' < "$WEB_DIR/VERSION")"
  fi

  if [ "$OPT_REVERT" -eq 1 ] && [ -z "$CURRENT_DIST_DIR" ]; then
    log "config.json 中的 \"dist_dir\" 为空，OpenList 已经在使用内置前端，无需切换。"
    exit 0
  fi
  if [ "$OPT_REVERT" -eq 0 ]; then
    check_web_dir
  fi

  detect_runtime
  if [ "$OPT_REVERT" -eq 1 ]; then
    NEW_DIST_DIR=""
  elif [ "$RUNTIME" = "container" ]; then
    NEW_DIST_DIR="${CONTAINER_DATA_PATH%/}/${WEB_DIR_NAME}"
  else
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
    install_web_files
  fi
  update_config "$NEW_DIST_DIR"
  restart_openlist || status=$?
  finish "$status"
}

main "$@"
