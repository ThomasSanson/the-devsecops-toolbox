#!/usr/bin/env sh
# Install Docker CLI if not already present

set -eu

log() { printf "%s\n" "$*"; }

# An earlier run could leave the Linux x86-64 docker in ~/.local/bin on a
# machine that cannot run it (a Mac). It answered nothing and hid any Docker
# installed later: remove it.
USER_DOCKER="$HOME/.local/bin/docker"
if [ -f "$USER_DOCKER" ] && [ ! -L "$USER_DOCKER" ] && ! "$USER_DOCKER" --version >/dev/null 2>&1; then
  log "Removing $USER_DOCKER: it cannot run on this machine."
  rm -f "$USER_DOCKER"
fi

if command -v docker >/dev/null 2>&1; then
  log "docker already installed: $(docker --version)"
  exit 0
fi

# Docker's Linux packages and archives do not run on macOS, and its Docker
# needs an application that runs the containers. Say which, and let the setup
# go on: only the tasks that start containers need it.
if [ "$(uname -s)" = "Darwin" ]; then
  log "docker not found. On macOS, install Docker Desktop, OrbStack or Colima to run the tasks that use containers:"
  log "  https://docs.docker.com/desktop/setup/install/mac-install/"
  exit 0
fi

log "docker not found. Installing..."

# Ensure root privileges for package installation
if [ "$(id -u)" -ne 0 ]; then
  if ! command -v sudo >/dev/null 2>&1 || ! sudo -n true 2>/dev/null; then
    log "sudo unavailable or blocked. Installing docker CLI via user-space tarball..."
    case "$(uname -m)" in
      x86_64 | amd64) DOCKER_ARCH=x86_64 ;;
      aarch64 | arm64) DOCKER_ARCH=aarch64 ;;
      *)
        log "Error: no Docker CLI archive for $(uname -m). Install Docker with your package manager."
        exit 1
        ;;
    esac
    mkdir -p ~/.local/bin
    if curl -fsSL "https://download.docker.com/linux/static/stable/${DOCKER_ARCH}/docker-26.0.0.tgz" | tar -xz -C ~/.local/bin --strip-components=1 docker/docker; then
      log "Docker CLI user-space installation successful."
      exit 0
    else
      log "Error: Failed to download and extract Docker tarball."
      exit 1
    fi
  fi
  log "Re-running with sudo..."
  sudo env PATH="$PATH" sh "$0"
  exit $?
fi

# Try to detect the package manager and install docker
if command -v apt-get >/dev/null 2>&1; then
  # Debian/Ubuntu
  log "Detected: Debian/Ubuntu (apt-get)"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq ca-certificates curl
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | tee /etc/apt/sources.list.d/docker.list >/dev/null
  apt-get update -qq
  apt-get install -y -qq docker-ce-cli docker-buildx-plugin docker-compose-plugin
elif command -v dnf >/dev/null 2>&1; then
  # Modern Fedora/RHEL
  log "Detected: Fedora/RHEL (dnf)"
  dnf install -y dnf-plugins-core
  dnf config-manager --add-repo https://download.docker.com/linux/fedora/docker-ce.repo
  dnf install -y docker-ce-cli docker-buildx-plugin docker-compose-plugin
elif command -v yum >/dev/null 2>&1; then
  # Legacy RHEL/CentOS
  log "Detected: RHEL/CentOS (yum)"
  yum install -y yum-utils
  yum-config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
  yum install -y docker-ce-cli docker-buildx-plugin docker-compose-plugin
elif command -v apk >/dev/null 2>&1; then
  # Alpine Linux
  log "Detected: Alpine Linux (apk)"
  apk add --no-cache docker-cli docker-cli-buildx docker-cli-compose
elif command -v pacman >/dev/null 2>&1; then
  # Arch Linux
  log "Detected: Arch Linux (pacman)"
  pacman -Sy --noconfirm docker docker-buildx docker-compose
elif command -v zypper >/dev/null 2>&1; then
  # openSUSE
  log "Detected: openSUSE (zypper)"
  zypper --non-interactive refresh
  zypper --non-interactive install docker
else
  log "Error: Unknown or unsupported package manager."
  exit 1
fi

# Verify installation
if command -v docker >/dev/null 2>&1; then
  log "docker installed successfully: $(docker --version)"
else
  log "Error: Failed to install docker."
  exit 1
fi
