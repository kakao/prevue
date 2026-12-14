#!/bin/sh
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

usage() { echo "사용법: sh tools/bake-plugin.sh <출력 폴더> | --check [<구운 폴더>]" >&2; exit 2; }

bake() {
  OUT="$1"
  mkdir -p "$OUT"
  OUT="$(cd "$OUT" && pwd)"
  J="$(python3 "$ROOT/tools/lint/gradle_jdk.py")"
  [ -n "$J" ] && export JAVA_HOME="$J"
  (cd "$ROOT/src/server" && ./gradlew -q ${GRADLE_FLAGS:-} bakePlugin -PbakeTo="$OUT" -Pkotlin.compiler.execution.strategy=in-process)
  [ -x "$ROOT/src/clients/viewer/node_modules/.bin/vite" ] || { echo "뷰어를 구울 node_modules 가 없다 — npm ci --prefix src/clients/viewer" >&2; exit 1; }
  node "$ROOT/src/clients/viewer/build.mjs" --out "$OUT/viewer" >/dev/null
  [ "$OUT" = "$ROOT/plugin" ] || cp "$ROOT/plugin/VERSION" "$OUT/VERSION"
}

case "${1:-}" in
  "") usage ;;
  --check)
    WANT="${2:-$ROOT/plugin}"
    TMP="$(mktemp -d)"
    trap 'rm -rf "$TMP"' EXIT
    bake "$TMP"
    FAIL=0
    for part in server toolchain viewer; do
      diff -r -x .gradle -x build "$TMP/$part" "$WANT/$part" || FAIL=1
    done
    [ "$FAIL" = 0 ] || { echo "구운 플러그인($WANT)이 소스에서 구운 것과 다르다 — sh tools/bake-plugin.sh plugin" >&2; exit 1; }
    echo "구운 플러그인($WANT)이 소스에서 구운 것과 같다"
    ;;
  -*) usage ;;
  *) bake "$1" ;;
esac
