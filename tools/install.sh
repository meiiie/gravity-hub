#!/usr/bin/env sh
# 1-line installer for NekoHub on macOS (Apple Silicon) and Linux (x86_64)
# Usage: curl -fsSL https://raw.githubusercontent.com/meiiie/neko-hub/main/tools/install.sh | sh
set -eu

REPO="${NEKOHUB_REPO:-meiiie/neko-hub}"
PORT="${NEKOHUB_PORT:-7420}"
HUB_ROOT="${HOME}/.gravity-hub"
BIN_DIR="${HUB_ROOT}/bin"
BIN_PATH="${BIN_DIR}/gravity-hub"

OS="$(uname -s | tr '[:upper:]' '[:lower:]')"
ARCH="$(uname -m)"

case "${OS}/${ARCH}" in
  darwin/arm64|darwin/aarch64)
    ASSET="gravity-hub-macos-arm64"
    ;;
  linux/x86_64|linux/amd64)
    ASSET="gravity-hub-linux-x86_64"
    ;;
  *)
    echo "Unsupported platform: ${OS}/${ARCH}. Build from source with: cargo build --release -p gravity-server" >&2
    exit 1
    ;;
esac

mkdir -p "${BIN_DIR}" "${HUB_ROOT}/logs"

URL="https://github.com/${REPO}/releases/latest/download/${ASSET}"
echo "=== NekoHub Installer (${OS}/${ARCH}) ==="
echo "[1/3] Downloading ${ASSET}..."
curl -fL --progress-bar "${URL}" -o "${BIN_PATH}"
chmod +x "${BIN_PATH}"

# Expose convenient symlink on PATH if writable
if [ -d "/usr/local/bin" ] && [ -w "/usr/local/bin" ]; then
  ln -sf "${BIN_PATH}" /usr/local/bin/gravity-hub
  ln -sf "${BIN_PATH}" /usr/local/bin/neko-hub
elif [ -d "${HOME}/.local/bin" ] || mkdir -p "${HOME}/.local/bin" 2>/dev/null; then
  ln -sf "${BIN_PATH}" "${HOME}/.local/bin/gravity-hub"
  ln -sf "${BIN_PATH}" "${HOME}/.local/bin/neko-hub"
fi

echo "[2/3] Starting NekoHub on http://127.0.0.1:${PORT} ..."
pkill -f "${BIN_PATH} serve" 2>/dev/null || true
nohup "${BIN_PATH}" serve --bind "0.0.0.0:${PORT}" >"${HUB_ROOT}/logs/nekohub.log" 2>&1 &

READY=0
for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
  if curl -fsS "http://127.0.0.1:${PORT}/healthz" >/dev/null 2>&1; then
    READY=1
    break
  fi
  sleep 0.4
done

if [ "${READY}" -ne 1 ]; then
  echo "NekoHub did not respond on http://127.0.0.1:${PORT}/healthz — check ${HUB_ROOT}/logs/nekohub.log" >&2
  exit 1
fi

TOKEN="$(tr -d '\r\n' < "${HUB_ROOT}/auth.token")"
LOCAL_URL="http://127.0.0.1:${PORT}/#token=${TOKEN}"

echo ""
echo "================================================================="
echo " NekoHub is LIVE!"
echo " Local URL : ${LOCAL_URL}"
echo " Connect to Cloud Relay (4G/Phone without Tunnel):"
echo "   ${BIN_PATH} login --relay <your-relay-url>"
echo "================================================================="
echo ""

if [ "${OS}" = "darwin" ] && command -v open >/dev/null 2>&1; then
  open "${LOCAL_URL}" || true
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "${LOCAL_URL}" >/dev/null 2>&1 || true
fi
