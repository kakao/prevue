#!/bin/sh
set -f
try_node() {
  node="$1"
  shift
  [ -f "$node" ] && [ -x "$node" ] || return
  version="$("$node" --version </dev/null 2>/dev/null)" || return
  major=${version#v}
  major=${major%%.*}
  case "$major" in
    ''|*[!0-9]*) return ;;
  esac
  [ "$major" -ge 24 ] && exec "$node" "$@"
  found="${found:-$version at $node}"
}

found=
IFS=:
for dir in $PATH; do
  case "$dir" in /*) try_node "$dir/node" "$@" ;; esac
done
for prefix in ${HOMEBREW_PREFIX:-/opt/homebrew:/usr/local}; do
  try_node "$prefix/bin/node" "$@"
  set +f
  for node in "$prefix"/opt/node@*/bin/node; do
    try_node "$node" "$@"
  done
done
echo "prevue: ${found:-Node.js not found}. Install Node.js 24 or newer from https://nodejs.org/ or add it to PATH, then restart the agent." >&2
exit 1
