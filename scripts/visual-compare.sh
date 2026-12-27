#!/usr/bin/env bash
# Run both revisions with the same Chrome, API, fixture and dependency versions.
set -euo pipefail
base=$(git rev-parse --verify --end-of-options "${1:-HEAD}^{commit}")
# The pre-squash main predates public/ and the components imported by controls.tsx.
# Only for this transition, reuse the exact baseline of the green diploma-work
# run 52001609435. Full Chrome checkout includes that branch. Fail if unavailable.
if [[ "$base" == ab49c30696aa7364fe7c04e8dde8e6056e91c7c2 ]]; then
  echo "Legacy main $base lacks the visual harness dependencies; using the release baseline."
  base=$(git rev-parse --verify '7131357f95df5e9ad934919416b7b12c47b990e0^{commit}')
fi
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
git archive "$base" src public index.html | tar -xf - -C "$scratch"
ln -s "$PWD/node_modules" "$scratch/node_modules"
mkdir -p "$scratch/tests/interface"
cp tests/interface/controls.{html,tsx} "$scratch/tests/interface/"
out="artifacts/tests/visual-$(date +%s)-$$"
export VISUAL_REFERENCE_DIR="$PWD/$out/reference"
echo "Visual comparison against $base in $out"
for phase in before after; do
  for theme in light dark; do
    args=(--update-visual=false)
    if [[ $phase == before ]]; then
      args=(--update-visual=true)
      export VISUAL_APP_ROOT="$scratch"
    else
      unset VISUAL_APP_ROOT
    fi
    node --import tsx tests/performance/load-test.mjs --profile=interface --browsers=chrome \
      --theme="$theme" --viewports=desktop,mobile --modals=false --quiet=true \
      --output="$out/$phase-$theme" "${args[@]}" "${@:2}"
  done
done
