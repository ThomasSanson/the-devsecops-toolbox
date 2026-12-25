#!/usr/bin/env sh
# Install Composer and the PHP it runs on (POSIX sh), for Renovate: it calls
# composer to refresh composer.lock, and the CI image ships neither.

set -eu

log() { printf "%s\n" "$*"; }

if command -v composer >/dev/null 2>&1; then
  log "Composer is already installed."
  exit 0
fi

log "Composer not found. Installing..."

# Ensure root privileges for package installation
if [ "$(id -u)" -ne 0 ]; then
  if ! command -v sudo >/dev/null 2>&1; then
    log "Error: root privileges required but sudo is not available."
    exit 1
  fi
  exec sudo env PATH="$PATH" sh "$0"
fi

if command -v apt-get >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get -o DPkg::Lock::Timeout=120 update -qq
  apt-get -o DPkg::Lock::Timeout=120 install -y -qq --no-install-recommends composer git php-cli php-curl unzip
elif command -v dnf >/dev/null 2>&1; then
  dnf install -y composer git php-cli php-common unzip
else
  log "Error: no supported package manager. Install Composer manually."
  exit 1
fi
