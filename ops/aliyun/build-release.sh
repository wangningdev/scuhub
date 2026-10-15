#!/usr/bin/env bash
# Run after npm ci, checks, and a Linux Next.js production build.
set -euo pipefail

fail() { printf '%s\n' "$1" >&2; exit 1; }
[[ $# -eq 1 ]] || fail "Usage: bash ops/aliyun/build-release.sh /absolute/new/release-directory"
[[ $1 == /* ]] || fail "Release directory must be an absolute path."
[[ $(uname -s) == Linux ]] || fail "Build and package this release on Linux."
[[ ! -e $1 && ! -L $1 ]] || fail "Release directory already exists."
source_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)
release=$(realpath -m -- "$1")
[[ ${release} != / && ${release} != "${source_root}" ]] || fail "Choose a new release directory."
case "${release}" in
  "${source_root}"/.next|"${source_root}"/.next/*|"${source_root}"/node_modules|"${source_root}"/node_modules/*|"${source_root}"/public|"${source_root}"/public/*|"${source_root}"/.git|"${source_root}"/.git/*)
    fail "Release directory must be outside source assets and dependencies." ;;
esac
[[ ! -e ${release} && ! -L ${release} ]] || fail "Release directory already exists."
[[ -d $(dirname -- "${release}") ]] || fail "Release parent directory must already exist."
[[ -f ${source_root}/.next/standalone/server.js && -d ${source_root}/.next/static ]] || fail "A standalone production build is required."
[[ -x ${source_root}/node_modules/.bin/esbuild ]] || fail "Install build dependencies first."

cd -- "${source_root}"
# Resolve the actual installed dependency tree, including nested packages.
dependencies=$(node <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const root = process.cwd();
const seen = new Set();
function visit(name, base) {
  const manifest = require.resolve(`${name}/package.json`, { paths: [base] });
  if (seen.has(manifest)) return;
  seen.add(manifest);
  const directory = path.dirname(manifest);
  const relative = path.relative(root, directory);
  if (!relative.startsWith(`node_modules${path.sep}`) || relative.includes('\n')) throw new Error('Unexpected dependency location');
  console.log(relative);
  const pkg = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  for (const dependency of Object.keys(pkg.dependencies || {})) visit(dependency, directory);
}
for (const name of ['tesseract.js', '@tesseract.js-data/chi_sim', 'playwright']) visit(name, root);
NODE
)

mkdir -- "${release}"
copy_tree() {
  # Next can copy build environment files into standalone. Never publish them.
  tar -C "$1" --exclude='.env*' -cf - . | tar -C "$2" -xf -
}
copy_tree "${source_root}/.next/standalone" "${release}"
mkdir -p -- "${release}/.next/static"
copy_tree "${source_root}/.next/static" "${release}/.next/static"
if [[ -d ${source_root}/public ]]; then
  mkdir -p -- "${release}/public"
  copy_tree "${source_root}/public" "${release}/public"
fi

node_modules/.bin/esbuild scripts/crawl-worker.ts \
  --bundle --platform=node --target=node22 --format=cjs \
  --external:tesseract.js --external:@tesseract.js-data/chi_sim --external:playwright \
  --define:import.meta.url=__SCU24H_IMPORT_META_URL__ \
  --banner:js="const __SCU24H_IMPORT_META_URL__ = require('node:url').pathToFileURL(__filename).href;" \
  --outfile="${release}/crawler.cjs"
node_modules/.bin/esbuild scripts/probe-browser-sources.ts \
  --bundle --platform=node --target=node22 --format=cjs \
  --external:tesseract.js --external:@tesseract.js-data/chi_sim --external:playwright \
  --define:import.meta.url=__SCU24H_IMPORT_META_URL__ \
  --banner:js="const __SCU24H_IMPORT_META_URL__ = require('node:url').pathToFileURL(__filename).href;" \
  --outfile="${release}/probe-browser-sources.cjs"
node_modules/.bin/esbuild ops/aliyun/register-sources.ts \
  --bundle --platform=node --target=node22 --format=cjs \
  --outfile="${release}/register-sources.cjs"
node_modules/.bin/esbuild ops/aliyun/import-browser-sources.ts \
  --bundle --platform=node --target=node22 --format=cjs \
  --external:tesseract.js --external:@tesseract.js-data/chi_sim \
  --define:import.meta.url=__SCU24H_IMPORT_META_URL__ \
  --banner:js="const __SCU24H_IMPORT_META_URL__ = require('node:url').pathToFileURL(__filename).href;" \
  --outfile="${release}/import-browser-sources.cjs"

while IFS= read -r directory; do
  mkdir -p -- "${release}/${directory}"
  copy_tree "${source_root}/${directory}" "${release}/${directory}"
done <<< "${dependencies}"

[[ -z $(find "${release}" -name '.env*' -print -quit) ]] || fail "Unexpected environment file in release."
[[ -f ${release}/node_modules/@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz ]] || fail "OCR language data missing."
printf 'Release ready: %s\n' "${release}"
