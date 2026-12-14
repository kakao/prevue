#!/bin/sh
# 원본 의존 설치는 npm ci --prefix src/clients/viewer. 타입 검사·Storybook 명령은 src/clients/viewer/package.json 의 scripts 에 있다.
set -eu
cd "$(dirname "$0")/../src/clients/viewer"
exec node build.mjs "$@"
