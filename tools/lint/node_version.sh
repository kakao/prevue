#!/bin/sh
set -efu
IFS= read -r pin < "${0%/*}/../../.node-version"
pin=${pin#v}
major=${pin%%.*}

quote() {
  case $1 in
    ''|*[!a-zA-Z0-9_./-]*)
      rest=$1
      printf "'"
      while [ "${rest#*\'}" != "$rest" ]; do
        printf "%s%s" "${rest%%\'*}" "'\\''"
        rest=${rest#*\'}
      done
      printf "%s'" "$rest" ;;
    *) printf '%s' "$1" ;;
  esac
}

version() {
  v=$(/bin/bash -c '
    set -m
    "$1" --version </dev/null &
    probe=$!
    (/bin/sleep 10 && kill -KILL -- "-$probe") >/dev/null &
    timer=$!
    wait "$probe"
    result=$?
    kill -KILL -- "-$timer"
    wait "$timer"
    exit "$result"
  ' sh "$1" 2>/dev/null) || return 1
  v=${v#v}
  [ -n "$v" ]
}

current=$(command -v node || :)
if [ -z "$current" ]; then
  why="node 가 PATH 에 없다"
elif ! version "$current"; then
  why="node 가 판을 말하지 못한다($current)"
elif [ "${v%%.*}" = "$major" ]; then
  exit 0
else
  why="node $v 로는 돌지 않는다($current)"
fi
exec >&2
printf '%s — %s.x 가 필요하다(.node-version 는 %s)\n' "$why" "$major" "$pin"
IFS=:
for dir in $PATH; do
  [ "$dir/node" != "$current" ] || continue
  [ -n "$dir" ] && [ -f "$dir/node" ] && [ -x "$dir/node" ] && version "$dir/node" && [ "${v%%.*}" = "$major" ] || continue
  if [ "$#" -gt 0 ]; then
    printf '깔린 %s 로 다시 돌린다: ' "$v"
  else
    printf '깔린 %s 를 쓰도록 부른 명령 앞에 붙여 다시 돌린다: ' "$v"
  fi
  printf 'PATH=%s:"$PATH"' "$(quote "$dir")"
  for arg do printf ' %s' "$(quote "$arg")"; done
  printf '\n'
  exit 1
done
printf 'Node %s 를 깔고 PATH 앞에 둔 뒤 다시 돌린다\n' "$pin"
exit 1
