#!/usr/bin/env bash
set -euo pipefail

# WebKit installs a large set of Ubuntu packages. Use the same archive on
# Azure and EC2 runners, retaining the configured suites and signing keys.
sudo find /etc/apt -maxdepth 2 -type f \( -name '*.list' -o -name '*.sources' \) \
  -exec sed -Ei 's#https?://(azure|[a-z0-9.-]+\.ec2)\.archive\.ubuntu\.com/ubuntu([/[:space:]]|$)#https://archive.ubuntu.com/ubuntu\2#g' {} +
