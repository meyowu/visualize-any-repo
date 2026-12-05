#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/lib.sh"

version=$(current_version)
git tag "v${version}"
