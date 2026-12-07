#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/home/alejandrojsn/cd-shelf"
NODE_BIN="/home/alejandrojsn/.nvm/versions/node/v22.16.0/bin/node"
PORT="3001"
URL="http://localhost:${PORT}"
LOG_FILE="${APP_DIR}/data/server.log"

mkdir -p "${APP_DIR}/data"

# Start the production server if it isn't already running
if ! curl -sf "${URL}/api/health" >/dev/null 2>&1; then
  cd "${APP_DIR}"
  NODE_ENV=production PORT="${PORT}" nohup "${NODE_BIN}" server/index.js >"${LOG_FILE}" 2>&1 &

  # Wait up to 5 seconds for the server to become ready
  for _ in $(seq 1 25); do
    if curl -sf "${URL}/api/health" >/dev/null 2>&1; then
      break
    fi
    sleep 0.2
  done
fi

xdg-open "${URL}" >/dev/null 2>&1 &
