#!/bin/sh
# 원본 한 벌에서 에이전트별 생성물을 만든다. 원본은 셋이다.
#   skills-src/      → plugin/skills/claude/ · plugin/skills/codex/ · plugin/skills/agy/   제품 — 플러그인에 실려 Prevue 사용자에게 간다
#   dev-skills-src/  → .claude/skills/ · .agents/skills/ · .agent/skills/   이 저장소를 개발할 때만 쓴다(implement · release)
#   AGENTS.md        → CLAUDE.md                          세션 규칙 — Codex 는 원본을, Claude Code 는 생성물을 읽는다
# 손으로 여러 벌을 고치면 공통 내용이 조용히 어긋난다. 원본은 여기 하나고, 나머지는 생성물이다.
#
# 스킬 폴더 아래의 .md 는 SKILL.md 든 하위 문서(implement/tools/*.md)든 모두 에이전트마다 만든다 — 하위 문서에도 에이전트별 구간이 있다.
# agy는 이름이 같으면 .agents/skills/보다 .agent/skills/를 우선하고, Codex는 .agent/skills/를 읽지 않는다(2026-12-01 임시 저장소 실측).
#
# 원본에서 한 에이전트에만 줄 구간은 제 줄에 놓인 표시로 감싼다.
#   <!-- only:claude -->  …  <!-- /only -->
#   <!-- only:codex -->   …  <!-- /only -->
#   <!-- only:codex agy -->  …  <!-- /only -->   여럿에 줄 구간은 이름을 띄어 적는다
# AGENTS.md 에는 두지 않는다 — Codex 는 AGENTS.md 를 원본째 읽어 표시가 그대로 보인다.
# 원본은 plugin/ 밖에 둔다 — Claude Code 는 매니페스트와 무관하게 플러그인 루트의 skills/<이름>/SKILL.md 를 스캔해 표시째 읽는다.
# 생성물은 skills/claude/ · skills/codex/ · skills/agy/ 한 단계 아래에 두고 매니페스트의 skills 경로로 가리킨다(D-138) — 기본 스캔에 안 잡힌다.
#
#   tools/gen-agents.sh           만든다 — 원본에 없는 생성물 문서는 지운다
#   tools/gen-agents.sh --check   만든 것이 커밋된 생성물과 다르면 무엇이 다른지 말하고 1로 끝난다
#
# 로컬은 BSD 도구라 POSIX sh·awk 만 쓴다.
set -eu
cd "$(dirname "$0")/.."

gen() {  # gen <claude|codex|agy> <원본> <출력>
  # 생성물이라는 표시를 frontmatter 바로 아래에 넣는다 — SKILL.md 는 frontmatter 로 시작해야 해서 맨 위에는 못 둔다.
  # frontmatter 가 없는 원본(AGENTS.md)은 맨 윗줄에 둔다.
  awk -v want="$1" -v src="$2" -v note="<!-- 생성물이다. $2 를 고치고 tools/gen-agents.sh 로 만든다 -->" '
    NR == 1 && $0 == "---" { fm = 1; print; next }
    NR == 1 { print note }
    fm == 1 && $0 == "---" { fm = 2; print; print note; next }
    /^<!-- only:(claude|codex|agy)( (claude|codex|agy))* -->$/ {
      if (tag != "") { printf "%s:%d: only 가 겹쳤다\n", src, NR > "/dev/stderr"; bad = 1 }
      tag = $0; sub(/^<!-- only:/, "", tag); sub(/ -->$/, "", tag); next
    }
    /^<!-- \/only -->$/ {
      if (tag == "") { printf "%s:%d: 여는 표시 없이 닫았다\n", src, NR > "/dev/stderr"; bad = 1 }
      tag = ""; next
    }
    /<!-- \/?only/ { printf "%s:%d: 표시는 제 줄에 혼자 둔다\n", src, NR > "/dev/stderr"; bad = 1 }
    tag == "" || index(" " tag " ", " " want " ") { print }
    END {
      if (tag != "") { printf "%s: only:%s 를 닫지 않았다\n", src, tag > "/dev/stderr"; bad = 1 }
      exit bad
    }' "$2" > "$3"
}

# out_dir <원본> <claude|codex|agy>
out_dir() {
  case "$1:$2" in
    skills-src:claude) echo plugin/skills/claude ;;
    skills-src:codex) echo plugin/skills/codex ;;
    skills-src:agy) echo plugin/skills/agy ;;
    dev-skills-src:claude) echo .claude/skills ;;
    dev-skills-src:codex) echo .agents/skills ;;
    dev-skills-src:agy) echo .agent/skills ;;
  esac
}
SRCS="skills-src dev-skills-src"
AGENTS="claude codex agy"

# docs <디렉터리> — 그 아래 스킬 폴더들의 .md 를 상대 경로로. 바로 아래의 .md(review.md 같은 규약 문서)는 스킬이 아니다.
# 파이프 대신 명령 치환으로 받는다 — while 서브셸에서는 DIFF=1 이 사라져 점검이 조용히 통과한다.
docs() {
  [ -d "$1" ] || return 0
  (cd "$1" && find . -mindepth 2 -type f -name '*.md' | sed 's|^\./||' | sort)
}

if [ "${1:-}" = "--check" ]; then
  T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
  DIFF=0
  for R in $SRCS; do
    for A in $AGENTS; do
      D="$(out_dir "$R" "$A")"
      for F in $(docs "$R"); do
        # 임시 파일은 원본 경로째 둔다 — 스킬 이름만으로 지으면 하위 문서끼리 겹친다.
        mkdir -p "$(dirname "$T/$A/$R/$F")"
        gen "$A" "$R/$F" "$T/$A/$R/$F"
        # cmp(diffutils)는 CI 이미지에 없을 수 있다 — coreutils 의 cksum 으로 견준다.
        [ -f "$D/$F" ] && [ "$(cksum < "$T/$A/$R/$F")" = "$(cksum < "$D/$F")" ] || { echo "$D/$F 가 $R/$F 에서 만든 것과 다르다"; DIFF=1; }
      done
      # 원본에 없는 문서가 생성물에만 남아 있으면 그것도 어긋난 것이다.
      for F in $(docs "$D"); do
        [ -f "$R/$F" ] || { echo "$D/$F 는 원본에 없다"; DIFF=1; }
      done
    done
  done
  gen claude AGENTS.md "$T/CLAUDE.md"
  [ -f CLAUDE.md ] && [ "$(cksum < "$T/CLAUDE.md")" = "$(cksum < CLAUDE.md)" ] || { echo "CLAUDE.md 가 AGENTS.md 에서 만든 것과 다르다"; DIFF=1; }
  # Claude Code 는 plugin/skills/<이름>/SKILL.md 를 매니페스트와 무관하게 읽는다 — 그 자리에 스킬이 있으면 에이전트별 생성물 옆에 한 번 더 실린다.
  for O in plugin/skills/*/SKILL.md; do
    [ -f "$O" ] || continue
    echo "$O 는 Claude Code 가 늘 읽는 자리다 — 생성물은 plugin/skills/<에이전트>/ 아래에만 둔다"; DIFF=1
  done
  [ "$DIFF" = 0 ] && { echo "에이전트별 스킬과 CLAUDE.md 가 원본과 맞다"; exit 0; }
  echo "skills-src/ · dev-skills-src/ · AGENTS.md 를 고치고 tools/gen-agents.sh 를 돌린다 — 생성물을 손으로 고치지 않는다"; exit 1
fi

for R in $SRCS; do
  for A in $AGENTS; do
    D="$(out_dir "$R" "$A")"
    for F in $(docs "$R"); do
      mkdir -p "$(dirname "$D/$F")"
      gen "$A" "$R/$F" "$D/$F"
    done
    for F in $(docs "$D"); do
      [ -f "$R/$F" ] || rm "$D/$F"
    done
  done
done
gen claude AGENTS.md CLAUDE.md
echo "plugin/skills/claude/ · plugin/skills/codex/ · plugin/skills/agy/ · .claude/skills/ · .agents/skills/ · .agent/skills/ · CLAUDE.md 를 만들었다"
