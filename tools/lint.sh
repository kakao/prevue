#!/bin/sh
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
sh "$ROOT/tools/lint/node_version.sh" sh "$0" "$@" || exit 2
node "$ROOT/tools/lint/viewer.mts" --deps || exit 2

if ! OUT="$(cd "$ROOT" && node --test 'tests/lint/*.test.mts' 2>&1)"; then
  printf '%s\n' "$OUT" | tail -60 >&2
  echo "검사를 못 했다: 린트 규칙의 자기 검사(tests/lint)가 실패했다" >&2
  exit 2
fi
if ! OUT="$(cd "$ROOT/src/clients/viewer" && node --test 'lint/*.test.mjs' 2>&1)"; then
  printf '%s\n' "$OUT" | grep -E '^not ok|✖|Error' | head -20 >&2
  echo "검사를 못 했다: 뷰어 날값 린트의 자기 검사(src/clients/viewer/lint)가 실패했다" >&2
  exit 2
fi

exec node "$ROOT/tools/lint/lint.mts" "$@"
