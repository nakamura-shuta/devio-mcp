#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"

mkdir -p dist

# Bundle to a single CJS file targeting Node 20+.
# --platform=node externalizes Node built-ins automatically.
# --minify reduces file size; legal-comments=inline preserves licenses.
npx esbuild src/server.ts \
  --bundle \
  --platform=node \
  --target=node20 \
  --format=esm \
  --outfile=dist/server.js \
  --minify \
  --legal-comments=inline \
  --banner:js="import{createRequire}from'module';const require=createRequire(import.meta.url);"

# SHA256 checksum co-located for marketplace CI verification.
shasum -a 256 dist/server.js | awk '{print $1"  server.js"}' > dist/server.js.sha256

BYTES=$(wc -c < dist/server.js)
echo "Bundle built: dist/server.js (${BYTES} bytes)"
cat dist/server.js.sha256
