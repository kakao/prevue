#!/bin/sh
# 스킬 평가(NFR-15 · D-55). 진짜 스킬 · 도움말에 가짜 prevue(tests/evals/prevue)를 끼운 평가용 플러그인을 build/eval-plugin 에
# 조립해 tests/evals/cases 의 케이스를 돌린다 — 렌더러 · 대상 저장소 없이. 심볼릭 링크로 엮지 않는다: 평가는 플러그인 트리 밖을
# 가리키는 링크를 읽지 않는다. 모델 호출이 들어 비용이 있다(케이스 6 × 3회 ≈ $5) — CI 에는 걸지 않고, 스킬 · 도움말을 고친 PR 에서
# 손으로 돌려 결과를 PR 에 적는다.
#   sh tools/skill-eval.sh                                   # 전부, 3회씩
#   sh tools/skill-eval.sh --case approval-first --runs 1
set -e
cd "$(dirname "$0")/.."
MCP=on
if [ "${1:-}" = --mcp ]; then MCP="${2:-}"; shift 2; fi
case "$MCP" in on|off) ;; *) echo "--mcp 는 on 이나 off" >&2; exit 2 ;; esac
P=build/eval-plugin
rm -rf "$P"
mkdir -p "$P/.claude-plugin" "$P/bin" "$P/cli" "$P/fixtures" "$P/evals"
# 스킬 자리는 설치본과 같게 매니페스트의 skills 경로로 가리킨다(D-138) — 기본 skills/ 스캔만으로 도는 평가는 그 경로를 안 본다
SERVERS=""
[ "$MCP" = on ] && SERVERS=',"mcpServers":{"prevue":{"command":"sh","args":["${CLAUDE_PLUGIN_ROOT}/bin/prevue-mcp"]}}'
printf '{"name":"prevue","description":"Prevue 스킬 평가용 — 가짜 prevue","skills":"./skills/claude/"%s}\n' "$SERVERS" > "$P/.claude-plugin/plugin.json"
mkdir -p "$P/skills"
cp -R plugin/skills/claude "$P/skills/claude"
cp -R plugin/cli/help "$P/cli/help"
cp plugin/cli/*.py "$P/cli/"
cp plugin/bin/prevue-mcp "$P/bin/prevue-mcp"
cp tests/evals/prevue "$P/bin/prevue" && chmod +x "$P/bin/prevue"
SERVED=""
[ "$MCP" = on ] && SERVED="--mocks off"
python3 -c 'import sys; sys.path.insert(0, "tools"); import skill_eval_common as c; c.fixtures(sys.argv[1])' "$P/fixtures"
python3 -c 'import shutil, sys; sys.path.insert(0, "tools"); import skill_eval_common as c
for name in c.case_names([c.CASES]):
    case = c.load_case(name, [c.CASES])
    if not c.runs_in(case, sys.argv[2]): continue
    shutil.copytree(case["dir"], sys.argv[1] + "/" + name)
    prompt = sys.argv[1] + "/" + name + "/prompt.md"
    text = open(prompt, encoding="utf-8").read()
    open(prompt, "w", encoding="utf-8").write("".join(l for l in text.splitlines(True) if not l.startswith("mcp:")))' "$P/evals" "$MCP"
set +e
claude plugin eval "$P" \
  --scaffold --trust-plugin --no-publish \
  --ablation none \
  --allow-tools Bash Edit Write "mcp__plugin_prevue_prevue__*" $SERVED \
  --max-cost-usd "${PREVUE_EVAL_MAX_USD:-15}" \
  --keep-temp --json "$P/result.json" \
  "$@"
RC=$?
[ -f "$P/result.json" ] && python3 tools/skill_eval_usage.py claude "$P/result.json" "$P/traces"
exit "$RC"
