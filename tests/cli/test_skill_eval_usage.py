"""tools/skill_eval_usage.py — 평가 한 회의 턴 · 호출 · 토큰 내역. 실행: python3 -m unittest discover -s tests/cli"""

import io
import json
import os
import shutil
import sys
import tempfile
import unittest
from contextlib import redirect_stdout

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "tools"))
import skill_eval_usage as U  # noqa: E402

NEXT = {"ok": False, "next": "prevue warmup /r/S.kt --background", "nextCall": {"tool": "warmup", "arguments": {"file": "/r/S.kt", "background": True}}}


def assistant(mid, usage, *blocks):
    return json.dumps({"type": "assistant", "message": {"id": mid, "usage": usage, "content": list(blocks)}})


def use(uid, name, **inp):
    return {"type": "tool_use", "id": uid, "name": name, "input": inp}


def result(uid, content):
    return json.dumps({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": uid, "content": content}]}})


def usage(fresh, read, write, out=1):
    return {"input_tokens": fresh, "cache_read_input_tokens": read, "cache_creation_input_tokens": write, "output_tokens": out}


CLAUDE = [
    json.dumps({"type": "system", "subtype": "init"}),
    assistant("m1", usage(2, 0, 20000), use("a", "Skill", skill="prevue:prevue")),
    result("a", "loaded"),
    assistant("m2", usage(2, 20000, 500), use("b", "ToolSearch", query="select:show,warmup")),
    result("b", [{"type": "tool_reference", "tool_name": "mcp__plugin_prevue_prevue__show"},
                 {"type": "tool_reference", "tool_name": "mcp__plugin_prevue_prevue__warmup"}]),
    assistant("m3", usage(2, 20500, 300), use("c", "mcp__plugin_prevue_prevue__show", target="/r/S.kt")),
    result("c", [{"type": "text", "text": json.dumps(NEXT)}]),
    assistant("m4", usage(2, 20800, 3000), use("d", "mcp__plugin_prevue_prevue__warmup", file="/r/S.kt", background=True)),
    result("d", [{"type": "text", "text": '{"ok":true}'}, {"type": "image", "source": {}}, {"type": "image", "source": {}}]),
    assistant("m5", usage(2, 23800, 100), use("e", "Edit", file_path="/r/S.kt"), use("f", "Read", file_path="/r/out/c.png")),
    result("e", "ok"),
    result("f", [{"type": "image", "source": {}}]),
    assistant("m6", usage(2, 23900, 50), use("g", "mcp__plugin_prevue_prevue__wait", file="/r/S.kt")),
    result("g", [{"type": "text", "text": '{"ok":true,"outcome":"BoardDone"}'}]),
    json.dumps({"type": "result", "usage": usage(12, 109000, 23950, 900), "total_cost_usd": 0.31}),
]


class ClaudeTraceTest(unittest.TestCase):
    def setUp(self):
        self.m = U.claude(CLAUDE)

    def test_requests_are_distinct_assistant_messages(self):
        self.assertEqual(self.m["requests"], 6)

    def test_input_totals_include_cache_read_and_write(self):
        self.assertEqual((self.m["input"], self.m["cache_read"], self.m["cache_write"]), (132962, 109000, 23950))
        self.assertEqual(self.m["first_input"], 20002)

    def test_calls_are_counted_by_kind(self):
        got = {k: self.m[k] for k in ("prevue_tool", "skill_read", "image_read", "edit", "waits", "tools_loaded")}
        self.assertEqual(got, {"prevue_tool": 3, "skill_read": 1, "image_read": 1, "edit": 1, "waits": 1, "tools_loaded": 2})

    def test_loaded_tool_definitions_are_measured_from_the_server_tools(self):
        self.assertGreater(self.m["tool_def_chars"], 1000)

    def test_images_come_from_tool_results(self):
        self.assertEqual(self.m["images"], 3)

    def test_the_next_call_with_the_same_arguments_follows_next_call(self):
        self.assertEqual((self.m["next_given"], self.m["next_followed"]), (1, 1))


class ShellPathTest(unittest.TestCase):
    def call(self, cmd, out=""):
        return {"type": "shell", "target": cmd, "output": out, "images": 0, "chars": len(out)}

    def test_shell_next_is_followed_by_the_same_command(self):
        calls = [self.call("/p/bin/prevue show /r/S.kt", json.dumps(NEXT)), self.call("/p/bin/prevue warmup /r/S.kt --background")]
        m = U.measure(calls, {})
        self.assertEqual((m["prevue_shell"], m["next_given"], m["next_followed"]), (2, 1, 1))

    def test_another_command_does_not_follow(self):
        calls = [self.call("prevue show /r/S.kt", json.dumps(NEXT)), self.call("prevue doctor /r/S.kt")]
        self.assertEqual(U.measure(calls, {})["next_followed"], 0)

    def test_help_does_not_take_the_place_of_the_next_call(self):
        calls = [self.call("prevue show /r/S.kt", json.dumps(NEXT)), self.call("prevue warmup --help"),
                 self.call("prevue warmup /r/S.kt --background")]
        self.assertEqual(U.measure(calls, {})["next_followed"], 1)

    def test_reads_split_into_skill_and_source(self):
        calls = [self.call("cat /p/skills/codex/prevue/SKILL.md"), self.call("sed -n 1,40p app/src/main/kotlin/S.kt"),
                 self.call("git status")]
        m = U.measure(calls, {})
        self.assertEqual((m["skill_read"], m["file_read"], m["other_shell"]), (1, 1, 1))


class CodexTest(unittest.TestCase):
    def test_rollout_gives_requests_and_first_input(self):
        rollout = [json.dumps({"type": "token_usage_record", "payload": {"usage": {"input_tokens": n}}}) for n in (30000, 31000, 33000)]
        decl = "declare const tools: { mcp__prevue__show(args: {}): Promise<CallToolResult>; mcp__prevue__wait(args: {}) }"
        rollout.append(json.dumps({"type": "response_item", "payload": {"type": "custom_tool_call_output", "output": [{"type": "input_text", "text": decl}]}}))
        trace = {"events": [{"tool": "Mcp", "input": 'prevue/show {"target": "/r/S.kt"}', "output": "cut"}],
                 "mcp_raw": {"0": {"output": json.dumps(NEXT), "chars": 900, "images": 4}},
                 "usage": {"input_tokens": 94000, "cached_input_tokens": 60000, "output_tokens": 700}}
        m = U.codex(trace, rollout)
        self.assertEqual((m["requests"], m["first_input"], m["input"], m["cache_read"]), (3, 30000, 94000, 60000))
        self.assertEqual((m["prevue_tool"], m["images"], m["body_chars"], m["next_given"]), (1, 4, 900, 1))
        self.assertEqual(m["tools_loaded"], 2)

    def test_without_a_rollout_requests_stay_unknown_as_zero(self):
        m = U.codex({"events": [], "usage": {"input_tokens": 5}})
        self.assertEqual((m["requests"], m["input"]), (0, 5))


class WorkspaceFileGradeTest(unittest.TestCase):
    def test_a_file_target_reads_the_run_workspace(self):
        import tempfile
        import skill_eval_common as C
        with tempfile.TemporaryDirectory() as ws:
            os.makedirs(os.path.join(ws, "app"))
            with open(os.path.join(ws, "app", "S.kt"), "w") as f:
                f.write("Modifier.padding(8.dp)")
            g = {"name": "fixed", "type": "regex", "target": {"source": "file", "path": "app/S.kt"}, "match": "not_contains", "pattern": "paddingg"}
            self.assertTrue(C.grade(g, {"events": [], "workspace": ws}, None)["pass"])
            self.assertFalse(C.grade(dict(g, match="contains"), {"events": [], "workspace": ws}, None)["pass"])
            self.assertFalse(C.grade(g, {"events": []}, None)["pass"])


class ClaudeFailureTest(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.build = scratch.name
        self.kept = os.path.join(self.build, "eval-failures")

    def report(self, started, *passed):
        plugin = os.path.join(self.build, "eval-plugin")
        shutil.rmtree(plugin, ignore_errors=True)
        os.makedirs(plugin)
        runs = []
        for i, ok in enumerate(passed, 1):
            trace = os.path.join(plugin, "trace-%d.jsonl" % i)
            with open(trace, "w") as f:
                f.write("\n".join(CLAUDE))
            runs.append({"passed": ok, "tracePath": trace})
        path = os.path.join(plugin, "result.json")
        with open(path, "w") as f:
            json.dump({"startedAt": started, "cases": [{"name": "a", "arms": {"with": runs}}]}, f)
        out = io.StringIO()
        with redirect_stdout(out):
            U.claude_report(path, os.path.join(plugin, "traces"))
        return out.getvalue()

    def files(self):
        return sorted(os.path.relpath(os.path.join(d, n), self.kept) for d, _, names in os.walk(self.kept) for n in names)

    def test_only_failed_runs_are_kept_and_outlive_the_next_run(self):
        first = ["2026-12-23T06-39-33-548Z/a/2.jsonl", "2026-12-23T06-39-33-548Z/result.json"]
        self.assertIn(os.path.join(self.kept, "2026-12-23T06-39-33-548Z"), self.report("2026-12-23T06:39:33.548Z", True, False))
        self.assertEqual(self.files(), first)
        self.report("2026-12-23T07:00:00.000Z", False)
        self.assertEqual(self.files(), first + ["2026-12-23T07-00-00-000Z/a/1.jsonl", "2026-12-23T07-00-00-000Z/result.json"])

    def test_a_passing_run_keeps_nothing(self):
        self.assertNotIn("실패한 회차", self.report("2026-12-23T06:39:33.548Z", True, True))
        self.assertEqual(self.files(), [])


class TableTest(unittest.TestCase):
    def test_runs_without_detail_print_nothing(self):
        out = io.StringIO()
        with redirect_stdout(out):
            U.table([{"case": "a", "seconds": 3, "detail": None}])
        self.assertEqual(out.getvalue(), "")

    def test_medians_per_case(self):
        rows = [{"case": "a", "seconds": s, "detail": dict(U.measure([], {"requests": r}), cost=c)}
                for s, r, c in ((10, 4, 0.1), (20, 6, 0.3), (30, 9, 0.2))]
        out = io.StringIO()
        with redirect_stdout(out):
            U.table(rows)
        line = out.getvalue().strip().splitlines()[-1]
        self.assertTrue(line.startswith("| a | 3 | 20s | 6 |"), line)
        self.assertTrue(line.endswith("| $0.200 |"), line)


if __name__ == "__main__":
    unittest.main()
