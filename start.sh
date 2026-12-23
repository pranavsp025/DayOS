#!/usr/bin/env bash
# Start backend + frontend + transcriber in one terminal. Ctrl+C stops everything.
#   ./start.sh              local dev (hot reload)
#   ./start.sh docker       backend + frontend in Docker, transcriber on host
#   add --no-tray           skip the transcriber
set -u
ROOT="$(cd "$(dirname "$0")" && pwd)"
# load .env without overriding variables already set in the shell
if [ -f "$ROOT/.env" ]; then
  while IFS='=' read -r k v; do
    [[ $k =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] && [ -z "${!k+x}" ] && export "$k=$v"
  done < "$ROOT/.env"
fi
export BE_PORT="${BE_PORT:-8000}" FE_PORT="${FE_PORT:-5173}"
export MEET_API="${MEET_API:-http://localhost:$BE_PORT}" DASHBOARD_URL="${DASHBOARD_URL:-http://localhost:$FE_PORT}"
MODE=local; TRAY=1
for a in "$@"; do
  case $a in docker) MODE=docker ;; --no-tray) TRAY=0 ;; *) echo "usage: $0 [docker] [--no-tray]"; exit 1 ;; esac
done

PIDS=()
run() { # run <name> <color> <cmd...>  → prefixed output
  local name=$1 color=$2; shift 2
  ( "$@" 2>&1 | sed -u "s/^/\x1b[${color}m[$name]\x1b[0m /" ) &
  PIDS+=($!)
}

cleanup() {
  trap - INT TERM EXIT
  echo -e "\n\x1b[33mStopping…\x1b[0m"
  pkill -INT -f "$ROOT/transcriber/tray.py" 2>/dev/null
  for p in "${PIDS[@]}"; do pkill -TERM -P "$p" 2>/dev/null; kill "$p" 2>/dev/null; done
  [ "$MODE" = docker ] && docker compose -f "$ROOT/docker-compose.yml" stop
  wait 2>/dev/null
  echo "All stopped."
}
trap cleanup INT TERM EXIT

# first-run setup (local only)
setup_local() {
  [ -d "$ROOT/backend/.venv" ] || { python3 -m venv "$ROOT/backend/.venv" && "$ROOT/backend/.venv/bin/pip" install -q -r "$ROOT/backend/requirements.txt"; }
  [ -d "$ROOT/frontend/node_modules" ] || (cd "$ROOT/frontend" && npm install --silent)
}
setup_tray() {
  local v="$ROOT/transcriber/.venv" req="$ROOT/transcriber/requirements.txt"
  cmp -s "$req" "$v/.ready" && return   # reinstall only when requirements change
  { [ -d "$v" ] || python3 -m venv --system-site-packages "$v"; } && "$v/bin/python" -m pip install -q -r "$req" && cp "$req" "$v/.ready"
}

if [ "$MODE" = docker ]; then
  docker compose -f "$ROOT/docker-compose.yml" up -d --build || exit 1
  run docker 36 docker compose -f "$ROOT/docker-compose.yml" logs -f --no-log-prefix backend
else
  setup_local
  run backend 36 bash -c "cd '$ROOT/backend' && exec .venv/bin/uvicorn main:app --reload --port $BE_PORT"
  run frontend 35 bash -c "cd '$ROOT/frontend' && exec npx vite --port $FE_PORT --strictPort"
fi

# wait for backend before starting the tray
for _ in $(seq 30); do curl -sf -o /dev/null http://localhost:$BE_PORT/tags && break; sleep 1; done

if [ "$TRAY" = 1 ]; then
  setup_tray
  run transcriber 32 bash -c "cd '$ROOT/transcriber' && exec .venv/bin/python -u '$ROOT/transcriber/tray.py'"
fi

echo -e "\x1b[1;32m✔ Dashboard: http://localhost:$FE_PORT   API: http://localhost:$BE_PORT/docs   (Ctrl+C to stop)\x1b[0m"
wait
