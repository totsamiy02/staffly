#!/usr/bin/env bash
set -euo pipefail

# WebKit installs a large set of Ubuntu packages. Use the same archive on
# Azure and EC2 runners, retaining the configured suites and signing keys.
archive=https://archive.ubuntu.com/ubuntu
if [[ ${1:-} == fallback ]]; then
  archive=https://us.archive.ubuntu.com/ubuntu
fi

# Runner images can point APT at a mirror list instead of a direct URL.
sudo find /etc/apt -maxdepth 2 -type f \( -name '*.list' -o -name '*.sources' \) \
  -exec sed -Ei \
    -e "s#https?://((azure|us|[a-z0-9.-]+\.ec2)\.)?archive\.ubuntu\.com/ubuntu([/[:space:]]|$)#$archive\3#g" \
    -e "s#mirror\+file:/+etc/apt/apt-mirrors\.txt([[:space:]]|$)#$archive\1#g" {} +
