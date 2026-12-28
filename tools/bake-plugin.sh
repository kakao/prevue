#!/bin/sh
set -eu
PINNED=""
WANT=""
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

usage() { echo "사용법: sh tools/bake-plugin.sh <출력 폴더> | --check [<구운 폴더>]" >&2; exit 2; }

bake() {
  python3 "$ROOT/tools/lint/node_version.py" || exit 1
  OUT="$1"
  mkdir -p "$OUT"
  OUT="$(cd "$OUT" && pwd)"
  [ "$OUT" = "$ROOT/plugin" ] && PINNED=1
  RELEASE=1
  [ "${WANT:-$OUT}" != "$ROOT/build/plugin" ] || RELEASE=""
  J="$(python3 "$ROOT/tools/lint/gradle_jdk.py")"
  [ -n "$J" ] && export JAVA_HOME="$J"
  (cd "$ROOT/src/server" && ./gradlew -q ${GRADLE_FLAGS:-} bakePlugin -PbakeTo="$OUT" ${PINNED:+-Pprevue.bakeJavac=21} -Pkotlin.compiler.execution.strategy=in-process)
  [ -x "$ROOT/src/clients/viewer/node_modules/.bin/vite" ] || { echo "뷰어를 구울 node_modules 가 없다 — npm ci --prefix src/clients/viewer" >&2; exit 1; }
  node "$ROOT/src/clients/viewer/build.mjs" --out "$OUT/viewer" >/dev/null
  python3 "$ROOT/tools/bake-client.py" "$OUT" ${RELEASE:+--release}
}

case "${1:-}" in
  "") usage ;;
  --check)
    WANT="$(cd "${2:-$ROOT/plugin}" && pwd)"
    TMP="$(mktemp -d)"
    trap 'rm -rf "$TMP"' EXIT
    [ "$WANT" = "$ROOT/build/plugin" ] || PINNED=1
    bake "$TMP"
    FAIL=0
    for part in bin cli skills; do
      diff -rq -x __pycache__ "$TMP/$part" "$WANT/$part" || FAIL=1
    done
    for entry in ${RELEASE:+prevue} prevue-mcp; do
      [ -x "$WANT/bin/$entry" ] || { echo "$WANT/bin/$entry is not executable"; FAIL=1; }
    done
    for part in server toolchain viewer; do
      diff -rq -x .gradle -x build -x '*.jar' "$TMP/$part" "$WANT/$part" || FAIL=1
      for jar in $(cd "$TMP/$part" && find . -name '*.jar'); do
        [ -f "$WANT/$part/$jar" ] || { echo "Only in $TMP/$part: $jar"; FAIL=1; continue; }
        python3 "$ROOT/tools/jar-entries.py" "$TMP/$part/$jar" "$WANT/$part/$jar" || { echo "$part/$jar 의 항목이 다르다"; FAIL=1; }
      done
      for jar in $(cd "$WANT/$part" && find . -name '*.jar' -not -path './.gradle/*' -not -path './build/*'); do
        [ -f "$TMP/$part/$jar" ] || { echo "Only in $WANT/$part: $jar"; FAIL=1; }
      done
    done
    [ "$FAIL" = 0 ] || { echo "구운 플러그인($WANT)이 소스에서 구운 것과 다르다 — sh tools/bake-plugin.sh plugin" >&2; exit 1; }
    echo "구운 플러그인($WANT)이 소스에서 구운 것과 같다"
    ;;
  -*) usage ;;
  *) bake "$1" ;;
esac
