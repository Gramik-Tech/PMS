#!/bin/zsh
set -euo pipefail
export PATH="$HOME/bin:$HOME/.local/pgsql/bin:$PATH"
export DYLD_LIBRARY_PATH="${DYLD_LIBRARY_PATH:-}:$HOME/.local/opt/openssl@3/lib"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
API="$ROOT/apps/api"
LOG=/tmp/pms-api.log
PIDFILE=/tmp/pms-api.pid

pg_ctl -D "$HOME/.local/pms-pgdata" status >/dev/null 2>&1 \
  || pg_ctl -D "$HOME/.local/pms-pgdata" -l "$HOME/.local/pms-pg.log" -o "-p 5432" start

if lsof -nP -iTCP:4000 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "PMS API already running on :4000"
  exit 0
fi

cd "$API"
nohup node dist/src/main >>"$LOG" 2>&1 &
echo $! >"$PIDFILE"
sleep 2

if lsof -nP -iTCP:4000 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "PMS API started (pid $(cat "$PIDFILE")) → http://127.0.0.1:4000/api/v1"
else
  echo "Failed to start API. Last log lines:"
  tail -30 "$LOG" || true
  exit 1
fi
