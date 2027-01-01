#!/bin/sh
set -eu
dir="$(CDPATH= cd "$(dirname "$0")" && pwd)"
exec /bin/sh "$dir/../src/mcp/bin/node.sh" "$dir/stop-worktree.mts" "$@"
