#!/usr/bin/env bash
# Tests der Oberfläche und des lokalen Modus. Voraussetzungen: Node 22 (node:sqlite), Python mit requirements.txt.
# Aufruf: bash tests/frontend/run.sh
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(cd ../.. && pwd)"
[ -d node_modules ] || npm install --no-audit --no-fund
PID=""
start_server() {
  if curl -sf http://127.0.0.1:8123/api/auth/status >/dev/null 2>&1; then echo "Port 8123 ist belegt (alter Server läuft noch)"; exit 1; fi
  export DATA_DIR="$(mktemp -d)"
  (cd "$ROOT" && CORS_ORIGINS=https://localhost exec python3 -m uvicorn app.main:app --port 8123 --log-level warning) &
  PID=$!
  for _ in $(seq 1 40); do curl -sf http://127.0.0.1:8123/api/auth/status >/dev/null && break; sleep 0.5; done
}
stop_server() {
  if [ -n "$PID" ]; then
    kill "$PID" 2>/dev/null || true
    wait "$PID" 2>/dev/null || true
    PID=""
  fi
  return 0
}
trap stop_server EXIT INT TERM

start_server
node smoke.js
node appshell.js
node bundled.js
stop_server

start_server
node analytics-test.js
stop_server

start_server
node hero-seasonal-test.js
stop_server

node db-test.js
node zip-test.js
node merge-test.js
node purge-test.js
node reminders-parity.js
node notify-test.js
node calendar-parity.js
node inventory-local-test.js
node local-boot.js

start_server
node sync-test.js
stop_server

start_server
node link-test.js
stop_server

start_server        # frische Datenbank: der Paritätstest legt selbst Daten an
node local-parity.js
stop_server
