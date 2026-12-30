# kics-scan disable=fd54f200-402c-4333-a5a4-36ef6709af2f,b03a748a-542d-44f4-bb86-9199ab4fd2d5,965a08d7-ef86-4f14-8792-4a3b2098937e
FROM mcr.microsoft.com/playwright:v1.65.2

WORKDIR /app

# Use bash with pipefail option to secure pipes (|)
SHELL ["/bin/bash", "-o", "pipefail", "-c"]

# Install task
# Curl retry/backoff/timeout flags throughout: shared-runner egress to
# Cloudflare-fronted hosts intermittently stalls; an unbounded curl then dies
# with exit 28 and kills the image build (observed in CI).
RUN sh -c "$(curl --location --retry 8 --retry-all-errors --retry-delay 5 --connect-timeout 15 --max-time 120 https://taskfile.dev/install.sh)" -- -d -b /usr/local/bin

# Install uv so `task copier` (which runs `uvx copier`) works from inside
# the dockerised test runner without depending on host Python/pip state.
# Pre-warm Python + copier so the first scenario doesn't pay the ~30-60 s
# cold-start cost fetching the interpreter and wheel on demand.
ENV UV_PYTHON_INSTALL_DIR=/opt/uv/python \
    UV_CACHE_DIR=/opt/uv/cache
RUN curl -LsSf --retry 8 --retry-all-errors --retry-delay 5 --connect-timeout 15 --max-time 120 https://astral.sh/uv/install.sh | \
      env UV_INSTALL_DIR=/usr/local/bin UV_NO_MODIFY_PATH=1 sh && \
    /usr/local/bin/uv python install 3.14 && \
    /usr/local/bin/uvx --python 3.14 --from copier==9.14.3 copier --version

# apt-get update fails when one of Ubuntu's package servers is in the middle of
# an update. This script runs it again, 5 times at most, 10 s apart.
COPY .config/apt/update.sh /tmp/apt-update.sh

# Install Docker CLI + Compose plugin so the runner can orchestrate ttyd
# containers from inside the test container via the mounted docker socket.
# The Playwright base image is Ubuntu, so we pull from the Ubuntu channel.
#
# The base image also leaves NodeSource's apt repository configured, and we
# install nothing from it. But `apt-get update` still reads it, so the day NodeSource
# answered 403 Forbidden, every pipeline in the project died on a package
# nobody here wanted. Dropping that source list makes this build depend only
# on the archives it actually installs from.
# hadolint ignore=DL3008
RUN install -m 0755 -d /etc/apt/keyrings && \
    curl -fsSL --retry 8 --retry-all-errors --retry-delay 5 --connect-timeout 15 --max-time 120 https://download.docker.com/linux/ubuntu/gpg | \
      gpg --dearmor -o /etc/apt/keyrings/docker.gpg && \
    chmod a+r /etc/apt/keyrings/docker.gpg && \
    UBUNTU_CODENAME="$(. /etc/os-release && echo "${VERSION_CODENAME}")" && \
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu ${UBUNTU_CODENAME} stable" \
      > /etc/apt/sources.list.d/docker.list && \
    rm -f /etc/apt/sources.list.d/nodesource.list && \
    sh /tmp/apt-update.sh && \
    apt-get install -y -qq --no-install-recommends \
      docker-ce-cli docker-compose-plugin \
      ca-certificates curl git golang-go jq libatomic1 pipx python3 unzip wget xz-utils && \
    rm -rf /var/lib/apt/lists/* /tmp/apt-update.sh
# The extra packages are the union of everything the .config/*/install.sh
# scripts may apt-install: dev:setup-environment runs INSIDE this runner for
# the init-effects scenarios, and when two workers hit a missing apt package
# simultaneously they race on the apt lock (exit 100, observed with unzip
# then xz-utils). Baking them all removes every scenario-time apt call.

# Run the tests on the Node that generated projects get (.config/node/version),
# not on the one the base image bakes in: Microsoft rebuilt v1.64.1 with Node 26
# under the same tag while the projects were still on Node 24.
# Renovate bumps that file, so the tests move to a new Node with the projects.
# The tarball is checked against the release's SHASUMS256.txt before use;
# /usr/local/bin comes before the image's /usr/bin on PATH.
# Node 26 no longer ships corepack, which gives the pnpm story its pnpm.
ARG COREPACK_VERSION=0.37.0
COPY .config/node/version /tmp/node-version
RUN NODE_VERSION="$(tr -d '[:space:]' < /tmp/node-version)" && \
    case "$(dpkg --print-architecture)" in \
      amd64) NODE_ARCH=x64 ;; \
      arm64) NODE_ARCH=arm64 ;; \
      *) echo "No Node build for $(dpkg --print-architecture)" >&2; exit 1 ;; \
    esac && \
    NODE_TARBALL="node-v${NODE_VERSION}-linux-${NODE_ARCH}.tar.xz" && \
    NODE_URL="https://nodejs.org/dist/v${NODE_VERSION}" && \
    curl -fsSL --retry 8 --retry-all-errors --retry-delay 5 --connect-timeout 15 --max-time 300 \
      -o "/tmp/${NODE_TARBALL}" "${NODE_URL}/${NODE_TARBALL}" && \
    NODE_SHA256="$(curl -fsSL --retry 8 --retry-all-errors --retry-delay 5 --connect-timeout 15 --max-time 120 \
      "${NODE_URL}/SHASUMS256.txt" | awk -v f="${NODE_TARBALL}" '$2 == f { print $1 }')" && \
    test -n "${NODE_SHA256}" && \
    echo "${NODE_SHA256}  /tmp/${NODE_TARBALL}" | sha256sum -c - && \
    tar -xJf "/tmp/${NODE_TARBALL}" -C /usr/local --strip-components=1 --no-same-owner && \
    rm -f "/tmp/${NODE_TARBALL}" /tmp/node-version && \
    test "$(node --version)" = "v${NODE_VERSION}" && \
    npm install --global --no-audit --no-fund "corepack@${COREPACK_VERSION}" && \
    corepack --version

# Copy dependency files first (cache optimization)
COPY .config/codeceptjs/package.json .config/codeceptjs/package-lock.json /app/.config/codeceptjs/

# Install dependencies (cached if package files unchanged), then the browser
# THIS playwright asks for. The base image only ever ships the browsers of its
# own release, while Renovate moves the image tag and the npm package apart:
# npm publishes first and the image tag follows days later, so the two are
# routinely a version out of step. Relying on the base image alone then makes
# every scenario die on "Executable doesn't exist at /ms-playwright/...".
# When both versions already agree the install is a no-op, so it costs nothing.
# The local binary, never npx: npx re-resolves from the registry on every call.
# CodeceptJS still passes two options that html-minifier, the maintained successor
# of html-minifier-terser, no longer knows. It would print a warning for each one
# on every failed test, so they go. Once CodeceptJS drops them, sed finds nothing.
WORKDIR /app/.config/codeceptjs
RUN npm ci && \
    sed -i -E '/^ *remove(ScriptType|StyleLinkType)Attributes: true,$/d' node_modules/codeceptjs/lib/html.js && \
    ./node_modules/.bin/playwright install chromium && \
    ln -s /app/.config/codeceptjs/node_modules/.bin/codeceptjs /usr/local/bin/codeceptjs

WORKDIR /app

# Copy remaining config files (steps, step_definitions, etc.)
COPY .config/codeceptjs /app/.config/codeceptjs
