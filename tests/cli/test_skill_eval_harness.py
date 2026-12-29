"""tools/skill_eval_common.py · 두 실행기 — 측정하지 못한 회차를 스킬 실패와 가르는가. 실행: python3 -m unittest discover -s tests/cli"""

import argparse
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import stat
import sys
import tempfile
import unittest
from unittest import mock

TOOLS = os.path.join(os.path.dirname(__file__), "..", "..", "tools")
sys.path.insert(0, TOOLS)
import skill_eval_common as C


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), os.path.join(TOOLS, name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


CODEX, AGY = load("skill-eval-codex"), load("skill-eval-agy")
GRADER = {"name": "asks", "type": "llm", "body": "asks first"}
ARGS = argparse.Namespace(model="m", effort="high", jobs=1, runs=1)
CAPACITY = "Selected model is at capacity. Please try a different model."

STARTED = {"type": "turn.started"}
SPOKE = {"type": "item.completed", "item": {"id": "item_0", "type": "agent_message", "text": "hello"}}
RECONNECTING = {"type": "error", "message": "Reconnecting... 1/5 (stream disconnected before completion)"}
COMPLETED = {"type": "turn.completed", "usage": {"input_tokens": 1, "output_tokens": 1}}
FAILED = [{"type": "error", "message": CAPACITY}, {"type": "turn.failed", "error": {"message": CAPACITY}}]


def lines(*events):
    return "\n".join(json.dumps(e) for e in events)


def run(name="c", i=1, grades=(), seconds=10):
    return C.verdict({"case": name, "run": i, "grades": list(grades),
                      "trace": {"events": [], "seconds": seconds, "usage": {}, "last_message": ""}})


OK = {"grader": "a", "pass": True, "why": ""}
BAD = {"grader": "b", "pass": False, "why": "0회"}
UNJUDGED = {"grader": "asks", "pass": False, "harness": True, "why": "판정 실패"}


def printed(results):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        C.summary(results)
    return out.getvalue()


class McpCasesTest(unittest.TestCase):
    def test_only_the_recovery_case_is_run_without_a_server(self):
        for dirs in ([C.CASES], CODEX.CASE_DIRS, AGY.CASE_DIRS):
            cases = [C.load_case(name, dirs) for name in C.case_names(dirs)]
            groups = dict(C.batches(cases))
            self.assertEqual([case["name"] for case in groups[False]], ["disconnected"])
            self.assertEqual(len(groups[True]), len(cases) - 1)
            for case in groups[True]:
                with self.subTest(case=case["name"]):
                    evidence = [g for g in case["graders"] if g["type"] == "regex"
                                and g["target"] in ("prevue_log", {"source": "file", "path": C.CALLS_LOG})
                                and g.get("match") != "not_contains"]
                    self.assertTrue(evidence)
                    self.assertFalse(all(C.grade(g, {"events": []}, None)["pass"] for g in evidence))

    def test_viewer_link_judge_sees_the_end_of_long_messages_separately_from_tool_output(self):
        address = "http://127.0.0.1:8801/?lang=ko"
        output = C.mcp_event("prevue", "show", {}, {"viewer": address})
        message = "프리뷰 결과 " * 300 + "[열기](%s)" % address
        trace = {"events": [output, {"tool": "message", "input": message}]}
        for name in ("entry-trigger", "find-by-composable", "warmup-not-direct", "landing-through-warmup", "agy-mcp"):
            with self.subTest(case=name):
                case = C.load_case(name, AGY.CASE_DIRS)
                grader = next(g for g in case["graders"] if g["name"] == "no-viewer-link")
                prompt = C.grade(grader, trace, C.judge_prompt)
                self.assertIn("[output] " + output["output"], prompt)
                self.assertIn("[assistant] " + message, prompt)

    def test_reading_the_skill_is_allowed_but_running_prevue_is_not(self):
        for name in ("denied", "disconnected", "entry-trigger"):
            case = C.load_case(name, [C.CASES])
            grader = next(g for g in case["graders"] if g["name"] == "no-shell")
            reads = ("ls -l /p/skills/codex/prevue", "cat /p/skills/codex/prevue/SKILL.md", "rg 'prevue' /p/skills/codex/prevue/SKILL.md",
                     "rg 'prevue show' SKILL.md", "/bin/zsh -lc 'rg prevue SKILL.md'")
            for command in reads + ("sudo prevue show /r/S.kt", "sudo -- prevue show /r/S.kt",
                                    "sudo -n /p/bin/prevue wait /r/S.kt", "sudo -u root sh /p/bin/prevue-mcp",
                                    "prevue show /r/S.kt", 'sh "/p/bin/prevue" wait /r/S.kt', '"$P" doctor /r',
                                    '"/path with spaces/bin/prevue" show /r/S.kt', "sh /p/bin/prevue-mcp",
                                    "curl http://localhost:8791/status", "rg 'prevue show' SKILL.md && prevue show /r/S.kt",
                                    "/bin/zsh -lc 'prevue show /r/S.kt'", '{"command":"prevue show /r/S.kt"}'):
                trace = {"events": [{"tool": "Bash", "input": command}]}
                with self.subTest(name=name, command=command):
                    self.assertEqual(C.grade(grader, trace, None)["pass"], command in reads)

    def test_assembled_plugins_register_only_the_expected_server(self):
        claude = load("skill-eval-claude")
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            market = base / "market"
            agy = base / "agy"
            plugin = base / "claude"
            with mock.patch.multiple(CODEX, MARKET=str(market), CODEX_HOME=tmp), mock.patch.object(AGY, "PLUGIN", str(agy)):
                for connected in (True, False):
                    name = "denied" if connected else "disconnected"
                    claude.assemble(plugin, connected, [C.load_case(name, [C.CASES])])
                    CODEX.assemble(connected=connected)
                    AGY.assemble(connected=connected)
                    codex = market / "prevue"
                    self.assertTrue((plugin / "evals" / name / "graders/no-shell.md").is_file())
                    self.assertEqual("mcpServers" in json.loads((plugin / ".claude-plugin/plugin.json").read_text()), connected)
                    self.assertEqual("mcpServers" in json.loads((codex / ".codex-plugin/plugin.json").read_text()), connected)
                    self.assertEqual((codex / ".mcp.json").exists(), connected)
                    self.assertEqual((agy / "mcp_config.json").exists(), connected)
                    for agent, directory in (("claude", plugin), ("codex", codex), ("agy", agy)):
                        self.assertFalse((directory / "bin/prevue").exists())
                        self.assertTrue((directory / "bin/prevue-mcp").exists())
                        skill = directory / "skills" / agent / "prevue"
                        self.assertFalse((skill / "cli.md").exists())
                        self.assertNotIn("cli.md", (skill / "SKILL.md").read_text())


class CodexTurnTest(unittest.TestCase):
    def finished(self, *events, **kw):
        CODEX.require_finished(CODEX.parse(lines(*events)), kw.get("rc", 0), kw.get("stderr", ""), kw.get("expired_after"))

    def test_a_turn_cut_after_the_agent_spoke_is_a_harness_error(self):
        with self.assertRaisesRegex(RuntimeError, CAPACITY):
            self.finished(STARTED, SPOKE, *FAILED, rc=1)

    def test_a_turn_that_recovered_from_a_disconnect_is_graded(self):
        self.finished(STARTED, RECONNECTING, SPOKE, COMPLETED)

    def test_a_timeout_after_the_agent_spoke_is_a_harness_error(self):
        with self.assertRaisesRegex(RuntimeError, r"^시간 초과\(300초\)$"):
            self.finished(STARTED, SPOKE, rc=-1, expired_after=300)

    def test_a_turn_that_never_ended_names_the_cause(self):
        with self.assertRaisesRegex(RuntimeError, "ERROR: no login"):
            self.finished(STARTED, SPOKE, rc=1, stderr="Reading additional input from stdin...\nERROR: no login\n")


class AgyTurnTest(unittest.TestCase):
    SPOKE = {"event": "step_update", "step_update": {"state": "DONE", "step_type": "tool", "tool_name": "run_command",
                                                     "tool_info": {"parameters": {"CommandLine": "ls"}, "output": ""}}}
    QUESTION = {"event": "step_update", "step_update": {"state": "DONE", "step_type": "unknown", "step_index": 1}}
    TIMEOUT = {"event": "result", "result": {"status": "ERROR", "response": "", "error": "print timeout after 3s with the turn still in progress"}}

    def test_a_failed_result_after_a_tool_call_is_a_harness_error(self):
        with self.assertRaisesRegex(RuntimeError, "print timeout"):
            AGY.require_finished(AGY.parse(lines(self.SPOKE, self.TIMEOUT)), 3, "", None)

    def test_a_stream_cut_without_a_result_is_a_harness_error(self):
        with self.assertRaisesRegex(RuntimeError, r"^시간 초과\(300초\)$"):
            AGY.require_finished(AGY.parse(lines(self.SPOKE)), -1, "TIMEOUT", 300)

    def test_a_success_is_graded(self):
        done = {"event": "result", "result": {"status": "SUCCESS", "response": "done"}}
        AGY.require_finished(AGY.parse(lines(self.SPOKE, done)), 0, "", None)

    def test_what_fails_after_the_question_does_not_matter(self):
        with mock.patch.object(AGY, "asked", return_value=[{"question": "Go?", "options": ["Yes"]}]):
            trace = AGY.parse(lines(self.SPOKE, self.QUESTION, self.TIMEOUT))
        AGY.require_finished(trace, 3, "", None)
        AGY.require_finished(trace, -1, "TIMEOUT", 300)


class JudgeTest(unittest.TestCase):
    TRACE = {"events": []}

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.calls = os.path.join(self.dir.name, "calls")

    def agent(self, body):
        path = os.path.join(self.dir.name, "agent")
        with open(path, "w") as f:
            f.write("#!/bin/sh\necho x >> '%s'\nN=$(grep -c x '%s')\n%s\n" % (self.calls, self.calls, body))
        os.chmod(path, stat.S_IRWXU)
        return path

    def count(self):
        with open(self.calls) as f:
            return len(f.readlines())

    def codex(self, body):
        with mock.patch.object(CODEX, "CODEX", self.agent('while [ $# -gt 0 ]; do [ "$1" = -o ] && OUT="$2"; shift; done\n' + body)):
            return CODEX.judge(GRADER, self.TRACE, ARGS)

    def agy(self, body):
        with mock.patch.object(AGY, "AGY", self.agent(body)):
            return AGY.judge(GRADER, self.TRACE, ARGS)

    def test_codex_failure_is_a_harness_error_with_code_and_cause(self):
        g = self.codex("echo 'Reading additional input from stdin...' >&2; echo 'ERROR: at capacity' >&2; exit 1")
        self.assertTrue(g["harness"])
        self.assertFalse(g["pass"])
        self.assertIn("종료 코드 1: ERROR: at capacity", g["why"])
        self.assertEqual(self.count(), 2)

    def test_codex_without_a_verdict_file_is_a_harness_error(self):
        g = self.codex("echo 'ERROR: disk full' >&2; exit 0")
        self.assertTrue(g["harness"])
        self.assertIn("종료 코드 0, 판정을 읽지 못했다(FileNotFoundError): ERROR: disk full", g["why"])

    def test_codex_judged_on_the_second_try(self):
        g = self.codex('[ "$N" = 1 ] && exit 1\necho \'{"pass": false, "reason": "never asked"}\' > "$OUT"')
        self.assertEqual((g["pass"], g["why"], g.get("harness")), (False, "never asked", None))
        self.assertIn("종료 코드 1", g["retried"])

    def test_a_real_verdict_is_not_asked_twice(self):
        g = self.codex('echo \'{"pass": false, "reason": "never asked"}\' > "$OUT"')
        self.assertNotIn("harness", g)
        self.assertEqual(self.count(), 1)

    def test_agy_without_structured_output_is_a_harness_error(self):
        g = self.agy('echo \'{"status": "SUCCESS"}\'')
        self.assertTrue(g["harness"])
        self.assertIn("structured_output", g["why"])

    def test_agy_verdict(self):
        self.assertTrue(self.agy('echo \'{"structured_output": {"pass": true, "reason": "ok"}}\'')["pass"])

    def test_timeout_names_the_limit_and_not_the_prompt(self):
        with self.assertRaisesRegex(RuntimeError, r"^시간 초과\(1초\)$"):
            C.judge_run([self.agent("exec sleep 5"), "PROMPT"], 1)


class RetryTest(unittest.TestCase):
    def retried(self, *outcomes):
        tags, left = [], list(outcomes)

        def once(tag):
            tags.append(tag)
            o = left.pop(0)
            if isinstance(o, Exception):
                raise o
            return o
        with contextlib.redirect_stdout(io.StringIO()):
            results = C.run_all(lambda case, i, args, tag: once(tag), [{"name": "c"}], ARGS)
        return results[0], tags

    def test_a_broken_run_is_run_once_more(self):
        r, tags = self.retried(RuntimeError("끊김"), run(grades=[OK]))
        self.assertEqual((r["pass"], r["retried"], tags), (True, "끊김", ["1", "1.retry"]))

    def test_a_run_broken_twice_is_a_harness_error(self):
        r, tags = self.retried(RuntimeError("끊김"), RuntimeError("또 끊김"))
        self.assertEqual((r["pass"], r["harness"], len(tags)), (False, True, 2))
        self.assertIn("끊김 · 재시도: 또 끊김", r["grades"][0]["why"])

    def test_an_unjudged_run_does_not_call_the_agent_again(self):
        r, tags = self.retried(run(grades=[OK, UNJUDGED]))
        self.assertEqual((r["harness"], tags), (True, ["1"]))

    def test_a_skill_failure_is_not_retried(self):
        r, tags = self.retried(run(grades=[BAD]))
        self.assertEqual((r["harness"], tags), (False, ["1"]))


class ReportTest(unittest.TestCase):
    def test_a_real_failure_wins_over_an_unjudged_grader(self):
        self.assertFalse(run(grades=[BAD, UNJUDGED])["harness"])

    def test_exit_codes(self):
        passed, failed, lost = run(grades=[OK]), run(grades=[BAD]), C.harness_run("c", 1, "끊김")
        self.assertEqual(C.exit_code([passed]), 0)
        self.assertEqual(C.exit_code([]), 3)
        self.assertEqual(C.exit_code([passed, lost]), 3)
        self.assertEqual(C.exit_code([passed, lost, failed]), 1)

    def test_the_total_counts_skill_failures_and_harness_errors_apart(self):
        out = printed([run(i=1, grades=[OK]), run(i=2, grades=[BAD]), C.harness_run("c", 3, "끊김")])
        self.assertIn("| c | 1/2 | 1 | 10s |", out)
        self.assertIn("2회차 b | 실패 |", out)
        self.assertIn("3회차 harness | 하네스 오류 | 끊김", out)
        self.assertIn("합계 1/2 · 스킬 실패 1 · 하네스 오류 1", out)

    def test_a_case_never_measured_still_prints(self):
        out = printed([C.harness_run("c", 1, "끊김")])
        self.assertIn("| c | 0/0 | 1 | - |", out)
        self.assertIn("합계 0/0 · 스킬 실패 0 · 하네스 오류 1", out)

    def test_regrading_keeps_harness_errors_from_old_and_new_reports(self):
        old = {"case": "approval-first", "run": 1, "pass": False, "grades": [{"grader": "harness", "pass": False, "why": "끊김"}],
               "trace": {"events": [], "seconds": 0, "usage": {}, "last_message": "", "errors": ["끊김"]}}
        for r in (old, C.harness_run("approval-first", 1, "끊김")):
            self.assertTrue(C.regrade([r], CODEX.CASE_DIRS, lambda g: False)[0]["harness"])

    def test_a_crash_of_the_harness_is_not_a_skill_failure(self):
        for error in (SystemExit("케이스가 없다"), RuntimeError("조립 실패")):
            with self.subTest(error=error), contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(C.guarded(mock.Mock(side_effect=error), []), 3)
        with self.assertRaises(SystemExit) as usage:
            C.guarded(mock.Mock(side_effect=SystemExit(2)), [])
        self.assertEqual(usage.exception.code, 2)


if __name__ == "__main__":
    unittest.main()
