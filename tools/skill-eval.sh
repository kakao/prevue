#!/bin/sh
set -e
cd "$(dirname "$0")/.."
exec node tools/skill-eval-claude.mts "$@"
