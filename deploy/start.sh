#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL required}"
: "${RUNTIME_API_KEY:?RUNTIME_API_KEY required}" "${BANDIT_API_KEY:?BANDIT_API_KEY required}"
export PORT="${PORT:-10000}"
optimizer_port=8000
if [[ "$PORT" == "$optimizer_port" ]]; then optimizer_port=8001; fi
export NODE_SERVICE_URL="http://127.0.0.1:$PORT${DASHBOARD_DIST:+/api}"
export BANDIT_SERVICE_URL="http://127.0.0.1:$optimizer_port"
if [[ "${1:-}" != --released ]]; then
  node migrations/run.js
  node bootstrap-admin.js
fi

# Only Node listens publicly. Restart the container if either process exits.
/opt/optimizer/bin/uvicorn main:app --app-dir bandit-service --host 127.0.0.1 --port "$optimizer_port" --workers 1 &
optimizer=$!
# A cold SciPy import can take seconds. Start the API once the optimizer responds.
trap 'kill -TERM "$optimizer" 2>/dev/null || true' EXIT
python3 - <<'PY'
import os
import time
from urllib.request import urlopen

deadline = time.monotonic() + 45
while time.monotonic() < deadline:
    try:
        with urlopen(os.environ['BANDIT_SERVICE_URL'] + '/health', timeout=1) as response:
            if response.status == 200:
                break
    except OSError:
        time.sleep(0.5)
else:
    raise SystemExit('Optimizer failed to become ready')
PY
node server.js &
api=$!
shutdown() {
  kill -TERM "$api" "$optimizer" 2>/dev/null || true
  wait "$api" "$optimizer" 2>/dev/null || true
}
trap shutdown EXIT
trap 'exit 0' TERM INT
wait -n
exit 1
