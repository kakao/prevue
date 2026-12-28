#!/bin/sh
set -e
cd "$(dirname "$0")/.."
exec python3 tools/skill-eval-claude.py "$@"
