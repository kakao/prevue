import argparse
from fnmatch import fnmatchcase
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

from skill_eval_common import CASES, NO_SHELL, ROOT, bake_eval_client, batches, case_names, fixtures, load_case
from skill_eval_usage import claude_report


def assemble(plugin, connected, cases):
    if plugin.exists():
        shutil.rmtree(plugin)
    manifest = Path(ROOT, "plugin/.claude-plugin/plugin.json")
    config = json.loads(manifest.read_text(encoding="utf-8"))
    if not connected:
        config.pop("mcpServers")
    target = plugin / ".claude-plugin/plugin.json"
    target.parent.mkdir(parents=True)
    target.write_text(json.dumps(config), encoding="utf-8")
    bake_eval_client(ROOT, plugin, target)
    (plugin / "fixtures").mkdir()
    fixtures(plugin / "fixtures")
    for case in cases:
        dest = plugin / "evals" / case["name"]
        shutil.copytree(case["dir"], dest)
        shutil.copy(NO_SHELL, dest / "graders")


def main(argv):
    parser = argparse.ArgumentParser(description="Claude Code 스킬 평가", allow_abbrev=False)
    parser.add_argument("--case", default="*")
    parser.add_argument("--tag", nargs="+", action="extend")
    parser.add_argument("--max-cost-usd", type=float, default=os.environ.get("PREVUE_EVAL_MAX_USD", "15"))
    args, extra = parser.parse_known_args(argv)
    names = [name for name in case_names([CASES]) if fnmatchcase(name, args.case)]
    cases = [load_case(name, [CASES]) for name in names]
    if args.tag:
        cases = [case for case in cases if set(args.tag).intersection(case["head"].get("tags", []))]
    if not cases:
        parser.error("평가할 케이스가 없습니다")
    rc, budget = 0, args.max_cost_usd
    for connected, group in batches(cases):
        if budget <= 0:
            return 2
        plugin = Path(ROOT, "build", "eval-plugin" if connected else "eval-disconnected")
        assemble(plugin, connected, group)
        result = plugin / "result.json"
        run = subprocess.run(["claude", "plugin", "eval", str(plugin), "--scaffold", "--trust-plugin", "--no-publish",
                              "--ablation", "none", "--allow-tools", "Bash", "Edit", "Write", "mcp__plugin_prevue_prevue__*",
                              "--mocks", "off", "--max-cost-usd", str(budget), "--keep-temp", "--json", str(result), *extra])
        if not result.is_file():
            return run.returncode or 2
        claude_report(result, plugin / "traces")
        report = json.loads(result.read_text(encoding="utf-8"))
        runs = {case["name"]: case["arms"]["with"] for case in report["cases"]}
        if report.get("partial") or any(not runs.get(case["name"]) for case in group):
            return 2
        budget -= report["costUsd"]
        if run.returncode not in (0, 1):
            return run.returncode
        failed = any(not attempt.get("passed") for batch in runs.values() for attempt in batch)
        rc = max(rc, run.returncode, int(failed))
    return rc


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
