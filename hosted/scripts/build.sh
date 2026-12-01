#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$project_root"
rm -rf dist
mkdir -p dist/server dist/.openai
node scripts/pwa.mjs
./node_modules/.bin/vite build customer --outDir ../dist/customer --emptyOutDir
node scripts/assemble.mjs
rm -rf dist/customer
cp .openai/hosting.json dist/.openai/hosting.json

echo "Built $project_root/dist"
