#!/bin/sh
set -eu
cd "$(dirname "$0")/../src/clients/viewer"
exec node build.mjs "$@"
