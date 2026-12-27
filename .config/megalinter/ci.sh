#!/usr/bin/env bash
set -euo pipefail

published_reports="$REPORT_OUTPUT_FOLDER"
export REPORT_OUTPUT_FOLDER="$published_reports.private"
rm -rf -- "$published_reports" "$REPORT_OUTPUT_FOLDER"

scan_status=0
/bin/bash /entrypoint.sh || scan_status=$?
if python3 .config/megalinter/sanitize-sarif.py &&
  mv -- "$REPORT_OUTPUT_FOLDER" "$published_reports"; then
  exit "$scan_status"
fi
[ "$scan_status" -ne 0 ] || scan_status=1
exit "$scan_status"
