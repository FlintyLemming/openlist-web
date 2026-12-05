#!/usr/bin/env bash
# Local OpenList backend for development and verification (port 5299).
# Usage: scripts/dev-backend.sh start [--rebuild] | stop | reset | status
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="${OPENLIST_SRC:-$ROOT/../OpenList}"
DIR="$ROOT/.dev-backend"
BIN="$DIR/openlist"
DATA="$DIR/data"
STORE="$DIR/storage"
PIDFILE="$DIR/pid"
LOG="$DIR/server.log"
PORT=5299
URL="http://localhost:$PORT"

alive() { [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; }
answers() { curl -sf "$URL/ping" >/dev/null 2>&1; }

start() {
  local rebuild=0
  [ "${1:-}" = "--rebuild" ] && rebuild=1
  if alive && answers; then
    echo "dev backend already running at $URL (pid $(cat "$PIDFILE"))"
    return 0
  fi
  mkdir -p "$DIR" "$STORE"
  if [ ! -x "$BIN" ] || [ "$rebuild" = 1 ]; then
    echo "building backend from $SRC (first build can take several minutes)..."
    (cd "$SRC" && go build -o "$BIN" .)
  fi
  if [ ! -f "$DATA/config.json" ]; then
    mkdir -p "$DATA"
    cat > "$DATA/config.json" <<JSON
{"dist_dir":"$ROOT/dist","temp_dir":"$DATA/temp","scheme":{"http_port":$PORT}}
JSON
  fi
  if [ ! -f "$ROOT/dist/index.html" ]; then
    echo "dist/index.html is missing; run 'pnpm run build' first" >&2
    return 1
  fi
  if [ "${INIT_WIZARD:-}" = 1 ]; then
    nohup "$BIN" server --data "$DATA" >"$LOG" 2>&1 &
  else
    OPENLIST_ADMIN_PASSWORD=admin nohup "$BIN" server --data "$DATA" >"$LOG" 2>&1 &
  fi
  echo $! > "$PIDFILE"
  local i
  for i in $(seq 1 60); do
    if answers; then break; fi
    if ! alive; then echo "backend exited; see $LOG" >&2; return 1; fi
    sleep 1
  done
  if ! answers; then echo "backend did not answer /ping within 60s; see $LOG" >&2; return 1; fi
  echo "dev backend running at $URL (pid $(cat "$PIDFILE"))"
  if [ "${INIT_WIZARD:-}" != 1 ]; then
    OPENLIST_URL="$URL" STORE="$STORE" "$ROOT/scripts/seed-storage.sh"
  fi
}

stop() {
  if alive; then
    kill "$(cat "$PIDFILE")" 2>/dev/null || true
    local i
    for i in $(seq 1 20); do alive || break; sleep 0.5; done
    alive && kill -9 "$(cat "$PIDFILE")" 2>/dev/null || true
    echo "dev backend stopped"
  else
    echo "dev backend not running"
  fi
  rm -f "$PIDFILE"
}

status() {
  if alive && answers; then
    echo "running at $URL (pid $(cat "$PIDFILE"))"
  elif alive; then
    echo "process alive (pid $(cat "$PIDFILE")) but /ping does not answer"
  else
    echo "not running"
  fi
}

case "${1:-}" in
  start) shift; start "$@" ;;
  stop) stop ;;
  reset) stop; rm -rf "$DATA" "$STORE"; echo "data and storage removed" ;;
  status) status ;;
  *) echo "usage: $0 start [--rebuild] | stop | reset | status" >&2; exit 2 ;;
esac
