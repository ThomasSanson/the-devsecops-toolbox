#!/usr/bin/env bash
# Install Node.js via nvm at the pinned version (read from ./version file).
#
# nvm installs into $HOME/.nvm — when invoked as root that's /root/.nvm,
# when invoked as a regular user that's /home/<user>/.nvm. Both work; the
# Dockerfile may run this script once per pass (root then user), producing
# one installation per target user.
#
# After installing Node, symlinks to node/npm/npx are created in
# $HOME/.local/bin so they are visible to sibling Taskfile subshells (which
# do not source nvm.sh).

set -eu

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
NODE_VERSION="${NODE_VERSION:-$(cat "$SCRIPT_DIR/version" 2>/dev/null)}"
NVM_VERSION="${NVM_VERSION:-v0.42.0}"
# SHA-256 of nvm's own install.sh at that version: change both together.
NVM_INSTALLER_SHA256="${NVM_INSTALLER_SHA256:-0c41bdc6d7fb9aa87d07a6e2dbac8584bc0ef76d59a2bfab625a83fe36917b80}"
TMP_DIR=""

log() { printf "%s\n" "$*"; }

if [ -z "$NODE_VERSION" ]; then
  log "Error: Could not determine node version. Check .config/node/version file."
  exit 1
fi

# Parallel tasks share this user's nvm aliases, npm configuration and symlinks.
# Keep the lock until all three executables are ready for sibling shells.
LOCK_HOME="$HOME/.local/state/devsecops"
mkdir -p "$LOCK_HOME"
if command -v flock >/dev/null 2>&1; then
  exec 9>"$LOCK_HOME/node-install.lock"
  flock 9
  trap 'rm -rf "$TMP_DIR"' EXIT
else
  # macOS ships no flock. With noclobber, bash creates the file or fails, in one
  # step, so the file is the lock. Not mkdir: the one of Ubuntu 26.04 can tell
  # two callers at once that each of them created the folder. The file holds its
  # owner's process id: a lock whose owner died without removing it is taken over.
  LOCK_FILE="$LOCK_HOME/node-install.lock.pid"
  until (set -C && echo "$$" >"$LOCK_FILE") 2>/dev/null; do
    owner="$(cat "$LOCK_FILE" 2>/dev/null || true)"
    if [ -n "$owner" ] && ! kill -0 "$owner" 2>/dev/null; then
      rm -f "$LOCK_FILE"
      continue
    fi
    sleep 1
  done
  trap 'rm -rf "$LOCK_FILE" "$TMP_DIR"' EXIT
fi

retry_cmd() {
  cmd="$1"
  max_attempts="${2:-5}"
  retry_delay_seconds="${3:-5}"
  attempt=1

  while [ "$attempt" -le "$max_attempts" ]; do
    if bash -c "$cmd"; then
      return 0
    fi

    if [ "$attempt" -lt "$max_attempts" ]; then
      log "Attempt ${attempt}/${max_attempts} failed. Retrying in ${retry_delay_seconds}s: ${cmd}"
      sleep "$retry_delay_seconds"
    fi

    attempt=$((attempt + 1))
  done

  log "Error: Command failed after ${max_attempts} attempts: ${cmd}"
  return 1
}

# install_apt_package <package> <what goes wrong without it>
install_apt_package() {
  if command -v apt-get >/dev/null 2>&1; then
    if [ "$(id -u)" -eq 0 ]; then
      DEBIAN_FRONTEND=noninteractive apt-get update -qq
      DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "$1"
    elif command -v sudo >/dev/null 2>&1; then
      sudo DEBIAN_FRONTEND=noninteractive apt-get update -qq
      sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "$1"
    else
      log "Warning: $1 missing and cannot be auto-installed (no sudo/apt-get). $2"
    fi
  else
    log "Warning: $1 missing and apt-get unavailable. $2"
  fi
}

# nvm install fetches node-*.tar.xz; xz-utils must be present.
if ! command -v xz >/dev/null 2>&1; then
  log "xz not found; installing xz-utils..."
  install_apt_package xz-utils "nvm install may fail."
fi

# Node 26 for Linux loads libatomic.so.1, which a bare Ubuntu does not have.
# ldconfig is in /sbin, which a user's PATH may leave out.
if [ "$(uname -s)" = Linux ] &&
  ! PATH="$PATH:/usr/sbin:/sbin" ldconfig -p 2>/dev/null | grep -q 'libatomic\.so\.1'; then
  log "libatomic not found; installing libatomic1..."
  install_apt_package libatomic1 "node may not start."
fi

export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"

# nvm aborts (exit 11) while npm carries a `prefix`/`globalconfig` setting —
# and it checks the moment nvm.sh is sourced (the auto-`use default` on load),
# before any explicit nvm command runs. A system Node or a reused CI container
# leaves `prefix=` in ~/.npmrc (a later `npm i -g` re-writes it between runs),
# so strip those lines BEFORE sourcing nvm.sh below. sed is always present;
# npm may not yet be on PATH.
if [ -f "$HOME/.npmrc" ]; then
  # -i.bak, not -i alone: the sed of macOS takes the next word as the suffix.
  sed -i.bak '/^prefix[[:space:]]*=/d; /^globalconfig[[:space:]]*=/d' "$HOME/.npmrc" 2>/dev/null || true
  rm -f "$HOME/.npmrc.bak"
fi

if [ ! -s "$NVM_DIR/nvm.sh" ]; then
  log "nvm not found. Installing nvm ${NVM_VERSION}..."
  # The project's mirror of raw.githubusercontent.com, for runners that cannot
  # reach GitHub (.env.dist).
  RAW_URL="${TASK_GITHUB_RAW_URL:-$(sed -n 's/^TASK_GITHUB_RAW_URL=//p' .env .env.dev .env.dist 2>/dev/null | head -n 1 | tr -d "\"'")}"
  RAW_URL="${RAW_URL%/}"
  NVM_INSTALLER_URL="${RAW_URL:-https://raw.githubusercontent.com}/nvm-sh/nvm/${NVM_VERSION}/install.sh"
  # A private folder: in /tmp itself, another account of the machine could put
  # its own file under the name this script is about to run.
  TMP_DIR="$(mktemp -d)"
  NVM_INSTALLER="$TMP_DIR/nvm-install.sh"
  if ! retry_cmd "curl -fsSL '${NVM_INSTALLER_URL}' -o '${NVM_INSTALLER}'"; then
    log "Error: Failed to download nvm installer."
    exit 1
  fi
  # macOS ships shasum, not sha256sum.
  CHECK="sha256sum -c"
  command -v sha256sum >/dev/null 2>&1 || CHECK="shasum -a 256 -c"
  if ! echo "$NVM_INSTALLER_SHA256  $NVM_INSTALLER" | $CHECK - >/dev/null 2>&1; then
    log "Error: the nvm installer is not the expected file (SHA-256 mismatch). It was not run."
    log "For another NVM_VERSION, set NVM_INSTALLER_SHA256 to the SHA-256 of its install.sh."
    exit 1
  fi
  if [ -n "$RAW_URL" ]; then
    # The nvm installer downloads nvm-exec and bash_completion from
    # raw.githubusercontent.com and clones github.com in its default git mode:
    # point it at the mirror and use its script mode, which only downloads files.
    sed -i.bak "s#https://raw.githubusercontent.com#${RAW_URL}#g" "$NVM_INSTALLER"
    METHOD=script bash "$NVM_INSTALLER" >/dev/null
  else
    bash "$NVM_INSTALLER" >/dev/null
  fi
fi

# nvm.sh expects some vars to exist; relax -u while sourcing.
set +u
# shellcheck disable=SC1091
. "$NVM_DIR/nvm.sh"
set -u

if nvm ls "$NODE_VERSION" >/dev/null 2>&1; then
  log "node ${NODE_VERSION} already installed via nvm."
else
  log "Installing node ${NODE_VERSION} via nvm..."
  nvm install "$NODE_VERSION"
fi

nvm alias default "$NODE_VERSION" >/dev/null
nvm use default >/dev/null

# Expose node/npm/npx to sibling Taskfile subshells via $HOME/.local/bin,
# which is on PATH in every shell that task spawns. Without these symlinks,
# `command -v npm` returns false in tasks like :commitlint:install because
# nvm.sh is only sourced in the shell that ran this installer.
NODE_BIN_DIR="$(dirname "$(nvm which "$NODE_VERSION")")"
mkdir -p "$HOME/.local/bin"
ln -sf "$NODE_BIN_DIR/node" "$HOME/.local/bin/node"
ln -sf "$NODE_BIN_DIR/npm" "$HOME/.local/bin/npm"
ln -sf "$NODE_BIN_DIR/npx" "$HOME/.local/bin/npx"

log "node installed successfully: $(node --version)"
log "npm installed successfully: $(npm --version)"
