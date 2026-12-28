#!/bin/sh
# 서버 단위 테스트는 느려서, 그 테스트가 읽는 입력(INPUTS)이 develop 과 같으면(문서만 고쳤다) 건너뛴다.
# 커밋하지 않은 변경과 새 파일도 본다.
#
#   sh tools/unit-test.sh            셋 다 돈다
#   sh tools/unit-test.sh --inputs   INPUTS 만 찍는다 — implement 의 화면 확인 판정이 읽는다
#
# 종료 코드: 0 통과 · 1 실패
set -u
SELF="$0"
cd "$(dirname "$0")/.."

INPUTS="src/clients/watcher src/server src/contract plugin/devices src/launcher src/clients/cli src/clients/mcp src/clients/sdk src/clients/viewer skills-src tools/gen-agents.sh"
[ "${1:-}" = "--inputs" ] && { echo "$INPUTS"; exit 0; }

FAIL=0

python3 tools/lint/node_version.py sh "$SELF" "$@" || exit 1

if [ ! -x src/clients/viewer/node_modules/.bin/vite ]; then
  echo "실패  뷰어 굽기 — src/clients/viewer 에 vite 가 없다: npm ci --prefix src/clients/viewer"
  exit 1
elif ! sh tools/gen-viewer.sh >/dev/null; then
  echo "실패  뷰어 굽기"
  exit 1
fi

# CI 는 python 3.9 로 돈다 — 있으면 그것으로 돌려 3.9 에서만 깨지는 문법을 밀기 전에 잡는다
PY="$(command -v python3.9 || command -v python3)"
if "$PY" -m unittest discover -s tests/cli; then
  echo "통과  MCP · SDK · 실행기($("$PY" --version 2>&1))"
else
  echo "실패  MCP · SDK · 실행기"
  FAIL=1
fi

if node --test tools/prevue-mcp.test.mjs tools/readme-shots.test.mjs; then
  echo "통과  개발 도구 MCP 호출과 캡처 정리"
else
  echo "실패  개발 도구 MCP 호출과 캡처 정리"
  FAIL=1
fi

if [ ! -x src/clients/viewer/node_modules/.bin/vitest ]; then
  echo "실패  뷰어 단위 테스트 — src/clients/viewer 에 vitest 가 없다: npm ci --prefix src/clients/viewer"
  FAIL=1
elif (cd src/clients/viewer && npm test --silent); then
  echo "통과  뷰어 단위 테스트(Vitest)"
else
  echo "실패  뷰어 단위 테스트"
  FAIL=1
fi

BASE="$(git merge-base origin/develop HEAD 2>/dev/null || echo origin/develop)"
# shellcheck disable=SC2086
if git diff --quiet "$BASE" -- $INPUTS && [ -z "$(git status --porcelain -- $INPUTS)" ]; then
  echo "건너뜀  서버 단위 테스트 — 그 입력($INPUTS)이 develop 과 같다"
else
  GRADLE_JDK="$(python3 tools/lint/gradle_jdk.py)"
  if (cd src/server && JAVA_HOME="${GRADLE_JDK:-${JAVA_HOME:-}}" ./gradlew --offline test); then
    TESTS="$(for module in src/server/* src/clients/watcher; do
      [ -f "$module/build.gradle.kts" ] && [ -d "$module/src/test/kotlin" ] || continue
      cat "$module"/build/test-results/test/*.xml 2>/dev/null
    done \
      | sed -n 's/.*<testsuite [^>]* tests="\([0-9]*\)".*/\1/p' | awk '{ n += $1 } END { print n + 0 }')"
    echo "통과  서버 단위 테스트 — tests=$TESTS"
  else
    echo "실패  서버 단위 테스트"
    FAIL=1
  fi
fi

exit "$FAIL"
