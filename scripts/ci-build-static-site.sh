#!/usr/bin/env bash
# Build the static site in the pinned Tome release image, offline.
# Same script in GitHub Actions and locally; only the image origin differs.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

usage() {
  cat <<EOF
Usage: ci-build-static-site.sh [-h]

Build dist/web/ in the Tome release image pinned by ./Dockerfile (FROM line),
with --network none and content/ mounted read-only.

Environment:
  TOME_IMAGE        Use this image instead of the pin (e.g. a locally built
                    ghcr.io/silentorb/tome:local; see silentorb-workbench scripts/ci-local.sh)
  TOME_WEB_BASE     Site base path for embedding (optional)
  MARLOTH_WEB_BASE  Legacy alias for TOME_WEB_BASE (optional)
EOF
}

case "${1:-}" in
  -h | --help)
    usage
    exit 0
    ;;
  "") ;;
  *)
    echo "Unknown option: $1" >&2
    usage >&2
    exit 1
    ;;
esac

if ! command -v docker >/dev/null 2>&1; then
  echo "docker not found on PATH." >&2
  exit 1
fi

pinned="$(sed -n 's/^FROM[[:space:]]\{1,\}\([^[:space:]]*\).*/\1/p' "${ROOT}/Dockerfile" | head -n 1)"
image="${TOME_IMAGE:-${pinned}}"
if [[ -z "${image}" ]]; then
  echo "No FROM line in ${ROOT}/Dockerfile and TOME_IMAGE is unset." >&2
  exit 1
fi
if [[ -z "${TOME_IMAGE:-}" ]]; then
  docker pull --quiet "${image}" >/dev/null
fi

web_base="${TOME_WEB_BASE:-${MARLOTH_WEB_BASE:-}}"
base_args=()
if [[ -n "${web_base}" ]]; then
  base_args=(--base "${web_base}")
fi

# The image runs as its own user (it writes generated files under /opt/tome), which
# need not match the caller's uid (GitHub runners are 1001), so open up the outputs.
mkdir -p "${ROOT}/dist" "${ROOT}/data"
chmod a+rwx "${ROOT}/dist" "${ROOT}/data"
echo "Building static site in ${image} (pin: ${pinned})"

docker run --rm --network none \
  -v "${ROOT}:/site:ro" \
  -v "${ROOT}/dist:/site/dist" \
  -v "${ROOT}/data:/site/data" \
  "${image}" \
  web:build \
  --repo /site \
  --content-dir /site/content \
  --db-path /site/data/tome.sqlite \
  --out-dir /site/dist/web \
  "${base_args[@]}"
