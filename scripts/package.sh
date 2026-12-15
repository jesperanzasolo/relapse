#!/usr/bin/env bash
# Builds dist/relapse-<version>.zip from extension/, ready for the Chrome Web Store
# or for sharing. Usage: ./scripts/package.sh
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/check.mjs
version=$(node -p "require('./extension/manifest.json').version")
mkdir -p dist
out="dist/relapse-${version}.zip"
rm -f "$out"
(cd extension && zip -qr "../$out" . -x '.*')
echo "Built $out"
