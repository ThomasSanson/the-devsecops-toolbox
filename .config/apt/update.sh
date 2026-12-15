#!/usr/bin/env sh
# apt-get update, run again when it fails (issue #405), for the image builds.
#
# While one of Ubuntu's package servers is in the middle of an update, it serves
# a package list whose size does not match its index. apt stops on "File has
# unexpected size", and its own Acquire::Retries does not cover that error.
# Another try, a few seconds later, often reaches a server that is up to date.
#
# Five tries at most, APT_UPDATE_PAUSE seconds apart (default 10), one line per
# failed try. After the last one, the build fails with apt's own exit code.

set -eu

ATTEMPTS=5
PAUSE="${APT_UPDATE_PAUSE:-10}"

attempt=1
while :; do
  status=0
  apt-get update -qq || status=$?
  if [ "${status}" -eq 0 ]; then
    exit 0
  fi
  echo "⚠️ apt-get update attempt ${attempt}/${ATTEMPTS} failed with exit code ${status}" >&2
  if [ "${attempt}" -ge "${ATTEMPTS}" ]; then
    exit "${status}"
  fi
  attempt=$((attempt + 1))
  sleep "${PAUSE}"
done
