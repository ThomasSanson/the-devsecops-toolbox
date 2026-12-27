#!/usr/bin/env bash
set -euo pipefail

published_reports="$REPORT_OUTPUT_FOLDER"
# Raw reports hold the repository credentials until the cleanup below. Every
# scanner already skips a folder of this name, so none copies them into a log.
export REPORT_OUTPUT_FOLDER="$PWD/.cache/megalinter-reports"
rm -rf -- "$published_reports" "$REPORT_OUTPUT_FOLDER"
mkdir -p -- "${REPORT_OUTPUT_FOLDER%/*}"

scan_status=0
/bin/bash /entrypoint.sh || scan_status=$?
if python3 .config/megalinter/sanitize-sarif.py &&
  mv -- "$REPORT_OUTPUT_FOLDER" "$published_reports"; then
  exit "$scan_status"
fi
[ "$scan_status" -ne 0 ] || scan_status=1
exit "$scan_status"
