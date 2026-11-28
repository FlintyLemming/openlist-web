#!/usr/bin/env bash
# Idempotently mount a Local storage on the dev backend and fill it with sample files.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
URL="${OPENLIST_URL:-http://localhost:5299}"
STORE="${STORE:-$ROOT/.dev-backend/storage}"
MOUNT="/本地存储"

# --- mount the storage -------------------------------------------------------
hash="$(printf '%s' 'admin-https://github.com/alist-org/alist' | shasum -a 256 | cut -d' ' -f1)"
token="$(curl -sf -X POST "$URL/api/auth/login/hash" -H 'Content-Type: application/json' \
  -d "{\"username\":\"admin\",\"password\":\"$hash\"}" | jq -r '.data.token // empty' || true)"
if [ -z "$token" ]; then
  echo "seed: cannot log in as admin/admin, skipping storage seed" >&2
  exit 0
fi
mkdir -p "$STORE"
count="$(curl -sf "$URL/api/admin/storage/list" -H "Authorization: $token" | jq -r '.data.total // 0')"
if [ "$count" = "0" ]; then
  addition="$(jq -cn --arg p "$STORE" '{root_folder_path:$p,thumbnail:false}')"
  body="$(jq -cn --arg m "$MOUNT" --arg a "$addition" '{mount_path:$m,driver:"Local",order:0,addition:$a}')"
  curl -sf -X POST "$URL/api/admin/storage/create" -H "Authorization: $token" \
    -H 'Content-Type: application/json' -d "$body" | jq -r '"storage create: " + (.message // "")'
fi

# --- sample files ------------------------------------------------------------
[ -e "$STORE/大目录/file-3000.txt" ] && exit 0

show="$STORE/影视/剧集/某剧 第一季"
mkdir -p "$show" "$STORE/文档" "$STORE/特殊字符" "$STORE/大目录"

if command -v ffmpeg >/dev/null 2>&1; then
  for n in 1 2 3 4; do
    ffmpeg -v error -y -f lavfi -i "testsrc=duration=5:size=640x360:rate=24" \
      -f lavfi -i "sine=frequency=$((300 + n * 100)):duration=5" \
      -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest "$show/某剧.S01E0$n.mp4"
  done
  ffmpeg -v error -y -i "$show/某剧.S01E01.mp4" -frames:v 1 -update 1 "$show/poster.jpg"
  cat > "$show/某剧.S01E01.chs.srt" <<'SRT'
1
00:00:00,500 --> 00:00:02,000
你好，世界

2
00:00:02,500 --> 00:00:04,500
这是第一集的字幕
SRT
else
  echo "seed: ffmpeg not found, skipping video and poster" >&2
fi
printf '# 某剧\n\n示例剧集目录。\n' > "$show/README.md"
cat > "$show/tvshow.nfo" <<'NFO'
<?xml version="1.0" encoding="UTF-8"?>
<tvshow><title>某剧</title><year>2024</year></tvshow>
NFO

printf '这是一个 GBK 编码的文本文件。\n中文内容测试。\n' | iconv -f UTF-8 -t GBK > "$STORE/文档/中文 GBK.txt"
printf '# 说明\n\n- 条目一\n- 条目二\n\n**加粗** 与 `代码`。\n' > "$STORE/文档/说明.md"
printf '{\n  "name": "openlist-web",\n  "debug": true\n}\n' > "$STORE/文档/config.json"
cat > "$STORE/文档/sample.pdf" <<'PDF'
%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length 44 >> stream
BT /F1 18 Tf 20 70 Td (Hello OpenList) Tj ET
endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
trailer << /Root 1 0 R /Size 6 >>
%%EOF
PDF
tmp="$(mktemp -d)"
printf 'extra content\n' > "$tmp/extra.txt"
(cd "$tmp" && zip -q "$STORE/文档/Extras.zip" extra.txt)
rm -rf "$tmp"

printf 'special chars\n' > "$STORE/特殊字符/a b#c?d%e+f&g.txt"
printf 'emoji\n' > "$STORE/特殊字符/emoji 🎬.txt"

for i in $(seq 1 3000); do : > "$STORE/大目录/$(printf 'file-%04d.txt' "$i")"; done

echo "seed: sample files created in $STORE"
