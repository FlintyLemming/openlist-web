#!/usr/bin/env bash
# Deploy pre-built openlist-web static assets from GitHub Releases for OpenList `dist_dir`.
# Works both directly (./scripts/deploy.sh [OPTIONS]) and via curl pipe:
#   curl -fsSL https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy.sh | bash -s -- [OPTIONS]

set -euo pipefail

DEFAULT_REPO="FlintyLemming/openlist-web"
DEFAULT_DIR="./openlist-web-dist"
DEFAULT_VERSION="latest"
ARCHIVE_NAME="openlist-web-dist.tar.gz"
CHECKSUM_NAME="SHA256SUMS.txt"

TMP_DIR=""
STAGE_DIR=""

log() {
  printf '[openlist-web] %s\n' "$*"
}

warn() {
  printf '[openlist-web] WARNING: %s\n' "$*" >&2
}

die() {
  printf '[openlist-web] ERROR: %s\n' "$*" >&2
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
  cat <<'EOF'
Deploy openlist-web release assets for OpenList external replacement (`dist_dir`).

Usage:
  ./scripts/deploy.sh [OPTIONS]
  curl -fsSL https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy.sh | bash -s -- [OPTIONS]

Options:
  -d, --dir <path>            Target directory for extracted dist files
                              (default: ./openlist-web-dist)
  -v, --version <tag>         Release tag: "latest" or version like "v0.1.0" / "0.1.0"
                              (default: latest)
  -c, --config <path>         Path to OpenList data/config.json to update "dist_dir"
                              (creates a timestamped .bak.<timestamp> backup first)
      --dist-dir-value <path> Value written to "dist_dir" when --config is used
                              (useful for Docker container paths; default: resolved --dir)
  -m, --mirror <url>          GitHub mirror/proxy URL prefix
                              (falls back to GITHUB_PROXY env var if unset)
  -r, --repo <owner/repo>     GitHub repository (default: FlintyLemming/openlist-web)
      --base-url <url>        Direct base URL override (fetches <url>/openlist-web-dist.tar.gz
                              and <url>/SHA256SUMS.txt; bypasses --repo and --mirror)
      --no-verify             Skip SHA256 checksum verification
      --force                 Allow replacing a non-empty directory that does not look
                              like an existing openlist-web dist directory
      --revert                Reset "dist_dir" to "" in --config (restores built-in UI)
      --dry-run               Print resolved URLs, paths, and planned actions only
  -h, --help                  Show this help message and exit

Environment:
  GITHUB_PROXY                Default GitHub mirror/proxy prefix when --mirror is not set

Examples:
  # Deploy latest release to /opt/openlist/openlist-web-dist
  ./scripts/deploy.sh --dir /opt/openlist/openlist-web-dist

  # Deploy and update OpenList config.json automatically
  ./scripts/deploy.sh --dir /opt/openlist/openlist-web-dist --config /opt/openlist/data/config.json

  # Docker deployment (host mount dir + container path in config.json)
  ./scripts/deploy.sh --dir /opt/openlist/openlist-web-dist \
    --config ./data/config.json --dist-dir-value /opt/openlist/custom-dist

  # Pin a specific release using a GitHub mirror
  ./scripts/deploy.sh --version v0.1.0 --mirror https://gh-proxy.com/ --dir /opt/openlist/openlist-web-dist

  # Revert back to the built-in official OpenList frontend
  ./scripts/deploy.sh --revert --config /opt/openlist/data/config.json
EOF
}

# Normalize a path to a clean absolute path without requiring GNU realpath/readlink -f.
normalize_abs_path() {
  local p="$1"
  [ -n "$p" ] || return 1

  case "$p" in
    /*) ;;
    *) p="$(pwd)/$p" ;;
  esac

  local result=""
  local seg=""
  local rest="$p"

  while [ -n "$rest" ]; do
    while [ "${rest#/}" != "$rest" ]; do
      rest="${rest#/}"
    done
    [ -n "$rest" ] || break

    case "$rest" in
      */*)
        seg="${rest%%/*}"
        rest="${rest#*/}"
        ;;
      *)
        seg="$rest"
        rest=""
        ;;
    esac

    case "$seg" in
      ""|".") ;;
      "..")
        result="${result%/*}"
        ;;
      *)
        result="${result}/${seg}"
        ;;
    esac
  done

  printf '%s\n' "${result:-/}"
}

strip_trailing_slashes() {
  local s="$1"
  while [ "$s" != "/" ] && [ "${s%/}" != "$s" ]; do
    s="${s%/}"
  done
  printf '%s\n' "$s"
}

is_dangerous_path() {
  local p="$1"
  [ -n "$p" ] || return 0

  case "$p" in
    "/"|"/bin"|"/sbin"|"/usr"|"/etc"|"/var"|"/lib"|"/lib64"|"/boot"|"/dev"|"/proc"|"/sys"|"/root"|"/home"|"/opt"|"/tmp"|"/System"|"/Library"|"/Applications"|"/Users"|"/private")
      return 0
      ;;
  esac

  if [ -n "${HOME:-}" ]; then
    local norm_home
    norm_home="$(normalize_abs_path "$HOME" 2>/dev/null || printf '%s' "$HOME")"
    if [ "$p" = "$norm_home" ]; then
      return 0
    fi
  fi

  return 1
}

validate_target_path() {
  local target="$1"
  local force="$2"

  if [ -z "$target" ]; then
    die "Target directory must not be empty."
  fi

  if is_dangerous_path "$target"; then
    die "Refusing to deploy to dangerous target path: $target"
  fi

  if [ -e "$target" ] || [ -L "$target" ]; then
    if [ ! -d "$target" ]; then
      die "Target path exists and is not a directory: $target"
    fi

    local phys=""
    phys="$(cd -P "$target" 2>/dev/null && pwd -P || true)"
    if [ -n "$phys" ] && is_dangerous_path "$phys"; then
      die "Refusing to deploy to dangerous target path: $target (resolves to $phys)"
    fi

    # Check if directory is non-empty (including dotfiles)
    local has_entries=0
    if [ -n "$(ls -A "$target" 2>/dev/null || true)" ]; then
      has_entries=1
    fi

    if [ "$has_entries" -eq 1 ]; then
      local looks_like_dist=0
      if [ -f "$target/index.html" ] && [ ! -e "$target/.git" ] && [ ! -f "$target/package.json" ]; then
        looks_like_dist=1
      fi

      if [ "$looks_like_dist" -eq 0 ] && [ "$force" -ne 1 ]; then
        die "Target directory '$target' is non-empty and does not look like an existing openlist-web dist directory (missing index.html or contains project files). Pass --force to overwrite."
      fi
    fi
  fi
}

download_file() {
  local url="$1"
  local dest="$2"

  if command -v curl >/dev/null 2>&1; then
    if ! curl -fsSL --retry 3 --retry-delay 1 -o "$dest" "$url"; then
      return 1
    fi
    return 0
  elif command -v wget >/dev/null 2>&1; then
    if ! wget -qO "$dest" "$url"; then
      return 1
    fi
    return 0
  else
    die "Neither curl nor wget is installed. Please install curl or wget and retry."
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
    die "No SHA256 tool found (checked: sha256sum, shasum, openssl). Install one or pass --no-verify."
  fi
}

extract_expected_sha256() {
  local sums_file="$1"
  local asset_name="$2"
  local line="" hash="" file=""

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

detect_json_tool() {
  if command -v jq >/dev/null 2>&1; then
    printf 'jq\n'
  elif command -v python3 >/dev/null 2>&1; then
    printf 'python3\n'
  elif command -v node >/dev/null 2>&1; then
    printf 'node\n'
  else
    return 1
  fi
}

validate_json_file() {
  local config_file="$1"
  local tool="$2"

  case "$tool" in
    jq)
      jq -e 'type == "object"' "$config_file" >/dev/null 2>&1
      ;;
    python3)
      python3 -c '
import json, sys
with open(sys.argv[1], "r", encoding="utf-8") as f:
    data = json.load(f)
if not isinstance(data, dict):
    sys.exit(1)
' "$config_file" >/dev/null 2>&1
      ;;
    node)
      node -e '
const fs = require("fs");
const data = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
if (data === null || typeof data !== "object" || Array.isArray(data)) {
  process.exit(1);
}
' -- "$config_file" >/dev/null 2>&1
      ;;
    *)
      return 1
      ;;
  esac
}

preserve_file_mode() {
  local src="$1"
  local dst="$2"
  local mode=""
  mode="$(stat -c '%a' "$src" 2>/dev/null || stat -f '%Lp' "$src" 2>/dev/null || true)"
  if [ -n "$mode" ]; then
    chmod "$mode" "$dst" 2>/dev/null || true
  fi
}

update_config_dist_dir() {
  local config_file="$1"
  local new_value="$2"
  local tool="$3"

  if [ ! -f "$config_file" ]; then
    die "Config file not found: $config_file"
  fi
  if [ ! -r "$config_file" ] || [ ! -w "$config_file" ]; then
    die "Config file is not readable/writable: $config_file"
  fi

  if ! validate_json_file "$config_file" "$tool"; then
    die "Config file is not a valid JSON object: $config_file"
  fi

  local ts backup_file suffix
  ts="$(date +%Y%m%d%H%M%S)"
  backup_file="${config_file}.bak.${ts}"
  suffix=1
  while [ -e "$backup_file" ]; do
    backup_file="${config_file}.bak.${ts}.${suffix}"
    suffix=$((suffix + 1))
  done

  cp -p "$config_file" "$backup_file" 2>/dev/null || cp "$config_file" "$backup_file"
  preserve_file_mode "$config_file" "$backup_file"

  local config_dir tmp_json
  config_dir="$(dirname "$config_file")"
  tmp_json="$(mktemp "${config_dir}/.config.json.tmp.XXXXXX")"

  local ok=0
  case "$tool" in
    jq)
      if jq --arg val "$new_value" '.dist_dir = $val' "$config_file" > "$tmp_json"; then
        ok=1
      fi
      ;;
    python3)
      if python3 -c '
import json, sys
src, dst, val = sys.argv[1], sys.argv[2], sys.argv[3]
with open(src, "r", encoding="utf-8") as f:
    data = json.load(f)
if not isinstance(data, dict):
    sys.exit(1)
data["dist_dir"] = val
with open(dst, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
    f.write("\n")
' "$config_file" "$tmp_json" "$new_value"; then
        ok=1
      fi
      ;;
    node)
      if node -e '
const fs = require("fs");
const [src, dst, val] = process.argv.slice(1);
const data = JSON.parse(fs.readFileSync(src, "utf8"));
if (data === null || typeof data !== "object" || Array.isArray(data)) {
  process.exit(1);
}
data.dist_dir = val;
fs.writeFileSync(dst, JSON.stringify(data, null, 2) + "\n", "utf8");
' -- "$config_file" "$tmp_json" "$new_value"; then
        ok=1
      fi
      ;;
  esac

  if [ "$ok" -ne 1 ] || [ ! -s "$tmp_json" ]; then
    rm -f "$tmp_json" 2>/dev/null || true
    die "Failed to update $config_file (backup kept at $backup_file)."
  fi

  preserve_file_mode "$config_file" "$tmp_json"
  mv "$tmp_json" "$config_file"

  LAST_CONFIG_BACKUP="$backup_file"
}

make_unique_backup_path() {
  local parent_dir="$1"
  local ts base candidate suffix
  ts="$(date +%Y%m%d%H%M%S)"
  base="${parent_dir}/.openlist-web-backup.$$.${ts}"
  candidate="$base"
  suffix=1
  while [ -e "$candidate" ] || [ -L "$candidate" ]; do
    candidate="${base}.${suffix}"
    suffix=$((suffix + 1))
  done
  printf '%s\n' "$candidate"
}

main() {
  local target_dir="$DEFAULT_DIR"
  local target_dir_set=0
  local version="$DEFAULT_VERSION"
  local config_path=""
  local dist_dir_value=""
  local mirror=""
  local mirror_set=0
  local repo="$DEFAULT_REPO"
  local base_url=""
  local verify=1
  local force=0
  local revert=0
  local dry_run=0

  while [ "$#" -gt 0 ]; do
    case "$1" in
      -d|--dir)
        [ "$#" -ge 2 ] || die "Option $1 requires a value."
        target_dir="$2"
        target_dir_set=1
        shift 2
        ;;
      --dir=*)
        target_dir="${1#*=}"
        target_dir_set=1
        shift
        ;;
      -v|--version)
        [ "$#" -ge 2 ] || die "Option $1 requires a value."
        version="$2"
        shift 2
        ;;
      --version=*)
        version="${1#*=}"
        shift
        ;;
      -c|--config)
        [ "$#" -ge 2 ] || die "Option $1 requires a value."
        config_path="$2"
        shift 2
        ;;
      --config=*)
        config_path="${1#*=}"
        shift
        ;;
      --dist-dir-value)
        [ "$#" -ge 2 ] || die "Option $1 requires a value."
        dist_dir_value="$2"
        shift 2
        ;;
      --dist-dir-value=*)
        dist_dir_value="${1#*=}"
        shift
        ;;
      -m|--mirror)
        [ "$#" -ge 2 ] || die "Option $1 requires a value."
        mirror="$2"
        mirror_set=1
        shift 2
        ;;
      --mirror=*)
        mirror="${1#*=}"
        mirror_set=1
        shift
        ;;
      -r|--repo)
        [ "$#" -ge 2 ] || die "Option $1 requires a value."
        repo="$2"
        shift 2
        ;;
      --repo=*)
        repo="${1#*=}"
        shift
        ;;
      --base-url)
        [ "$#" -ge 2 ] || die "Option $1 requires a value."
        base_url="$2"
        shift 2
        ;;
      --base-url=*)
        base_url="${1#*=}"
        shift
        ;;
      --no-verify)
        verify=0
        shift
        ;;
      --force)
        force=1
        shift
        ;;
      --revert)
        revert=1
        shift
        ;;
      --dry-run)
        dry_run=1
        shift
        ;;
      -h|--help)
        print_help
        exit 0
        ;;
      --)
        shift
        if [ "$#" -gt 0 ]; then
          die "Unexpected positional argument(s): $*"
        fi
        ;;
      -*)
        die "Unknown option: $1 (use --help for usage)"
        ;;
      *)
        die "Unexpected positional argument: $1 (use --help for usage)"
        ;;
    esac
  done

  # Handle --revert mode
  if [ "$revert" -eq 1 ]; then
    if [ -z "$config_path" ]; then
      die "--revert requires --config <path>."
    fi
    local abs_config
    abs_config="$(normalize_abs_path "$config_path")" || die "Invalid --config path: $config_path"

    if [ "$dry_run" -eq 1 ]; then
      log "Dry-run mode (no files will be modified):"
      log "  Action:       revert to built-in OpenList frontend"
      log "  Config file:  $abs_config"
      log "  Planned edit: backup config and set \"dist_dir\" to \"\""
      exit 0
    fi

    local json_tool=""
    json_tool="$(detect_json_tool)" || die "Updating config.json requires one of: jq, python3, or node."

    LAST_CONFIG_BACKUP=""
    update_config_dist_dir "$abs_config" "" "$json_tool"
    log "Reverted dist_dir to \"\" in $abs_config"
    log "Backup saved to: $LAST_CONFIG_BACKUP"
    log "Next step: restart OpenList and refresh your browser to use the official built-in frontend."
    exit 0
  fi

  # Validate and normalize target directory
  if [ "$target_dir_set" -eq 1 ] && [ -z "$target_dir" ]; then
    die "Target directory (--dir) must not be empty."
  fi
  local abs_target_dir
  abs_target_dir="$(normalize_abs_path "$target_dir")" || die "Invalid target directory: $target_dir"

  # Always check dangerous paths (even in dry-run)
  if is_dangerous_path "$abs_target_dir"; then
    die "Refusing to deploy to dangerous target path: $abs_target_dir"
  fi

  # Normalize version
  if [ -z "$version" ]; then
    die "Option --version must not be empty."
  fi
  case "$version" in
    *[[:space:]]*|*/*)
      die "Invalid --version value: $version"
      ;;
    latest)
      ;;
    [0-9]*)
      version="v${version}"
      ;;
  esac

  # Resolve mirror (CLI flag takes precedence over GITHUB_PROXY)
  local effective_mirror=""
  if [ "$mirror_set" -eq 1 ]; then
    effective_mirror="$mirror"
  elif [ -n "${GITHUB_PROXY:-}" ]; then
    effective_mirror="$GITHUB_PROXY"
  fi

  # Build download URLs
  local effective_base=""
  if [ -n "$base_url" ]; then
    effective_base="$(strip_trailing_slashes "$base_url")"
  else
    [ -n "$repo" ] || die "Option --repo must not be empty."
    local raw_base=""
    if [ "$version" = "latest" ]; then
      raw_base="https://github.com/${repo}/releases/latest/download"
    else
      raw_base="https://github.com/${repo}/releases/download/${version}"
    fi
    if [ -n "$effective_mirror" ]; then
      effective_mirror="$(strip_trailing_slashes "$effective_mirror")"
      effective_base="${effective_mirror}/${raw_base}"
    else
      effective_base="$raw_base"
    fi
  fi

  local archive_url="${effective_base}/${ARCHIVE_NAME}"
  local checksum_url="${effective_base}/${CHECKSUM_NAME}"

  # Resolve config path and dist_dir value
  local abs_config=""
  local effective_dist_dir_value=""
  if [ -n "$config_path" ]; then
    abs_config="$(normalize_abs_path "$config_path")" || die "Invalid --config path: $config_path"
    if [ -n "$dist_dir_value" ]; then
      effective_dist_dir_value="$dist_dir_value"
    else
      effective_dist_dir_value="$abs_target_dir"
    fi
  elif [ -n "$dist_dir_value" ]; then
    warn "--dist-dir-value was provided without --config and will not modify any config file."
  fi

  # Dry-run summary
  if [ "$dry_run" -eq 1 ]; then
    log "Dry-run mode (no downloads or file modifications will be performed):"
    log "  Version:      $version"
    log "  Archive URL:  $archive_url"
    if [ "$verify" -eq 1 ]; then
      log "  Checksum URL: $checksum_url"
    else
      log "  Checksum URL: (verification disabled via --no-verify)"
    fi
    log "  Target dir:   $abs_target_dir"
    if [ -n "$abs_config" ]; then
      log "  Config file:  $abs_config"
      log "  dist_dir:     $effective_dist_dir_value"
    else
      log "  Config file:  (none; will print manual config.json snippet)"
    fi
    log "  Planned actions:"
    log "    1. Download ${ARCHIVE_NAME}$([ "$verify" -eq 1 ] && printf ' and verify SHA256 via %s' "$CHECKSUM_NAME" || printf ' (SHA256 skipped)')"
    log "    2. Extract and validate index.html + assets/"
    log "    3. Stage and atomically deploy into $abs_target_dir"
    if [ -n "$abs_config" ]; then
      log "    4. Backup $abs_config and set \"dist_dir\" to \"$effective_dist_dir_value\""
    fi
    exit 0
  fi

  # Pre-flight checks before downloading
  validate_target_path "$abs_target_dir" "$force"

  local json_tool=""
  if [ -n "$abs_config" ]; then
    [ -f "$abs_config" ] || die "Config file not found: $abs_config"
    [ -r "$abs_config" ] && [ -w "$abs_config" ] || die "Config file is not readable/writable: $abs_config"
    json_tool="$(detect_json_tool)" || die "Updating config.json requires one of: jq, python3, or node."
    if ! validate_json_file "$abs_config" "$json_tool"; then
      die "Config file is not a valid JSON object: $abs_config"
    fi
  fi

  if ! command -v tar >/dev/null 2>&1; then
    die "tar is required but not installed."
  fi

  # Download into temporary directory
  TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/openlist-web-deploy.XXXXXX")"
  local archive_file="${TMP_DIR}/${ARCHIVE_NAME}"
  local checksum_file="${TMP_DIR}/${CHECKSUM_NAME}"
  local extract_dir="${TMP_DIR}/extracted"

  log "Downloading ${ARCHIVE_NAME} from ${archive_url}..."
  if ! download_file "$archive_url" "$archive_file"; then
    if [ -z "$base_url" ]; then
      die "Failed to download ${archive_url}. Check network/version or try --mirror <proxy-url> / GITHUB_PROXY."
    else
      die "Failed to download ${archive_url}."
    fi
  fi

  # Verify SHA256 checksum before touching target
  if [ "$verify" -eq 1 ]; then
    log "Downloading ${CHECKSUM_NAME} for SHA256 verification..."
    if ! download_file "$checksum_url" "$checksum_file"; then
      die "Failed to download ${checksum_url}. Pass --no-verify only if you explicitly want to skip checksum verification."
    fi

    local expected_sha="" actual_sha=""
    expected_sha="$(extract_expected_sha256 "$checksum_file" "$ARCHIVE_NAME")" \
      || die "Could not find a valid SHA256 entry for ${ARCHIVE_NAME} in ${CHECKSUM_NAME}."
    actual_sha="$(compute_sha256 "$archive_file")"

    if [ "$actual_sha" != "$expected_sha" ]; then
      die "SHA256 checksum mismatch for ${ARCHIVE_NAME}! Expected ${expected_sha}, got ${actual_sha}. Target directory was not modified."
    fi
    log "SHA256 verified (${actual_sha})."
  else
    warn "Skipping SHA256 verification (--no-verify)."
  fi

  # Extract and validate archive layout
  mkdir -p "$extract_dir"
  if ! tar -xzf "$archive_file" -C "$extract_dir"; then
    die "Failed to extract ${ARCHIVE_NAME}."
  fi

  if [ ! -f "${extract_dir}/index.html" ] || [ ! -d "${extract_dir}/assets" ]; then
    die "Extracted archive is invalid: expected index.html and assets/ at archive root."
  fi

  # Read version from extracted VERSION file if present
  local installed_version=""
  if [ -f "${extract_dir}/VERSION" ]; then
    installed_version="$(tr -d '\r\n' < "${extract_dir}/VERSION" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"
  fi

  # Stage on target filesystem and perform atomic/rollback-safe swap
  local parent_dir
  parent_dir="$(dirname "$abs_target_dir")"
  mkdir -p "$parent_dir"

  STAGE_DIR="$(mktemp -d "${parent_dir}/.openlist-web-stage.XXXXXX")"
  cp -R "${extract_dir}/." "${STAGE_DIR}/"
  chmod 0755 "$STAGE_DIR"
  chmod -R a+rX "$STAGE_DIR"

  if [ -e "$abs_target_dir" ] || [ -L "$abs_target_dir" ]; then
    local backup_dir
    backup_dir="$(make_unique_backup_path "$parent_dir")"
    if ! mv "$abs_target_dir" "$backup_dir"; then
      die "Failed to move existing target directory aside: $abs_target_dir"
    fi
    if ! mv "$STAGE_DIR" "$abs_target_dir"; then
      mv "$backup_dir" "$abs_target_dir" 2>/dev/null || true
      die "Failed to activate new dist directory at $abs_target_dir; previous directory was restored."
    fi
    STAGE_DIR=""
    rm -rf "$backup_dir"
  else
    if ! mv "$STAGE_DIR" "$abs_target_dir"; then
      die "Failed to move staged dist directory into $abs_target_dir"
    fi
    STAGE_DIR=""
  fi

  log "Deployed openlist-web to: $abs_target_dir"
  if [ -n "$installed_version" ]; then
    log "Installed version: $installed_version"
  else
    log "Installed version: unknown (VERSION file not present in archive)"
  fi

  # Update config.json if requested
  if [ -n "$abs_config" ]; then
    LAST_CONFIG_BACKUP=""
    update_config_dist_dir "$abs_config" "$effective_dist_dir_value" "$json_tool"
    log "Updated \"dist_dir\" in $abs_config -> $effective_dist_dir_value"
    log "Config backup saved to: $LAST_CONFIG_BACKUP"
    log "Next step: restart OpenList (or your Docker container) and refresh your browser."
  else
    log "Next steps:"
    cat <<EOF
  1. Set "dist_dir" in your OpenList data/config.json:

     {
       "dist_dir": "${abs_target_dir}"
     }

     (For Docker, mount "${abs_target_dir}" into the container, e.g.
      "${abs_target_dir}:/opt/openlist/custom-dist:ro", and set "dist_dir"
      to the container path "/opt/openlist/custom-dist".)

  2. Restart OpenList and refresh your browser.
EOF
  fi
}

main "$@"
