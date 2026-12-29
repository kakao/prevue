#!/bin/sh
# Kotlin 소스 · 뷰어 날값 · 개발용 README 린트 — 에이전트는 판단하지 않고 이것을 돌려 결과만 받는다.
#   sh tools/lint.sh                       작업 PR 전(기준 origin/develop)
#   sh tools/lint.sh --base origin/main    릴리즈 PR(CI)
# 종료 코드: 0 통과 · 1 위반 · 2 검사를 못 했다
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

python3 "$ROOT/tools/lint/node_version.py" sh "$0" "$@" || exit 2
python3 "$ROOT/tools/lint/viewer.py" --deps || exit 2

# CI 는 python 3.9 로 도므로 자기 검사도 3.9 가 있으면 그것으로 돈다 — 새 python 으로만 보면 3.10+ 문법이 로컬을 지나 CI 에서 깨진다
PY="$(command -v python3.9 || command -v python3)"
# macOS 기본은 /usr/bin/python3 가 3.9 라 이름이 아니라 버전으로 본다
if ! "$PY" -c 'import sys; sys.exit(sys.version_info[:2] != (3, 9))'; then
  echo "경고: python 3.9 가 없어 $("$PY" --version 2>&1) 로 자기 검사를 돈다 — CI(3.9)에서만 깨지는 문법은 못 잡는다" >&2
fi

# 규칙이 심은 위반을 잡는지부터 본다. 못 잡으면 통과가 아무것도 말하지 않는다.
if ! OUT="$(cd "$ROOT" && "$PY" -m unittest discover -s tests/lint 2>&1)"; then
  echo "$OUT" | tail -20 >&2
  echo "검사를 못 했다: 린트 규칙의 자기 검사(tests/lint)가 실패했다" >&2
  exit 2
fi
if ! OUT="$(cd "$ROOT/src/clients/viewer" && node --test 'lint/*.test.mjs' 2>&1)"; then
  echo "$OUT" | grep -E '^not ok|✖|Error' | head -20 >&2
  echo "검사를 못 했다: 뷰어 날값 린트의 자기 검사(src/clients/viewer/lint)가 실패했다" >&2
  exit 2
fi

exec python3 "$ROOT/tools/lint/lint.py" "$@"
