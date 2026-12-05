#!/usr/bin/env bash
set -euo pipefail
. "$(dirname "$0")/common.sh"

env_dir=$(env_path "$1")
terraform -chdir="$env_dir" init -input=false
terraform -chdir="$env_dir" plan -out=plan.tfplan
