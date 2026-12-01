#!/bin/sh
# 설치본에는 Node 없이 쓸 생성물만 싣는다.
# 원본 의존 설치는 npm ci --prefix viewer-src. 생성은 sh tools/gen-viewer.sh, 파일 목록과 바이트 비교는 --check.
# 타입 검사·Storybook 명령은 viewer-src/package.json 의 scripts 에 있다.
set -eu
cd "$(dirname "$0")/../viewer-src"
exec node build.mjs "$@"
