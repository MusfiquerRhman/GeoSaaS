#!/bin/bash
set -euo pipefail
if [ ! -f /data/database/planet-import-complete ]; then
  if [ -f /data/database/alohris-import-started ]; then
    echo 'Previous import did not finish. Inspect the log and use a fresh map database volume.' >&2
    exit 1
  fi
  touch /data/database/alohris-import-started
  /run.sh import
fi
exec /run.sh run
