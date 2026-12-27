#!/usr/bin/env bash
set -euo pipefail

# Leave time for the browser checks if a package mirror transfers too slowly.
install_dependencies() {
  sudo timeout --signal=INT --kill-after=20s 6m \
    "$(command -v node)" node_modules/playwright/cli.js install-deps "$@"
}

status=0
install_dependencies "$@" || status=$?
case "$status" in
  0) exit 0 ;;
  124|137) ;;
  *) exit "$status" ;;
esac

echo 'WebKit dependency installation timed out. Retrying once via the US Ubuntu archive.'
bash "$(dirname "$0")/use-ubuntu-archive.sh" fallback
sudo timeout --signal=INT --kill-after=20s 2m dpkg --configure -a
install_dependencies "$@"
