import io
import json
import os
import sys
import time
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "tools"))
import mcp_call_limit as M  # noqa: E402

START = {"event": "start", "seconds": 660, "at": 100.0}


class MeasureTest(unittest.TestCase):
    def test_answer_before_result_is_survived(self):
        self.assertEqual(M.measure([START, {"event": "end", "at": 760.0}], [99.0, 760.1], 660, 0), M.Survived(660))

    def test_result_without_answer_is_cut(self):
        self.assertEqual(M.measure([START, {"event": "cancel", "at": 400.0}], [400.0], 660, 0), M.Cut(300.0, True))

    def test_cut_without_cancel_notice_still_has_limit(self):
        self.assertEqual(M.measure([START], [99.0, 400.0], 660, 0), M.Cut(300.0, False))

    def test_answer_after_cut_is_not_survived(self):
        self.assertEqual(M.measure([START, {"event": "end", "at": 760.0}], [400.0], 660, 0), M.Cut(300.0, False))

    def test_rows_tell_limit_and_cancel_notice(self):
        for measured, cells in ((M.Survived(660), "660초 통과 | -"), (M.Cut(300.04, True), "300.0초에 끊김 | 받음"),
                                (M.Cut(1800.0, False), "1800.0초에 끊김 | 없음")):
            with self.subTest(measured=measured):
                self.assertEqual(M.row("codex", "1", measured), "| codex | 1 | %s |" % cells)

    def test_missing_call_result_or_seconds_is_unmeasured(self):
        for events, results in (([], [400.0]), ([START], [99.0]), ([dict(START, seconds=6)], [400.0])):
            with self.subTest(events=events, results=results), self.assertRaises(M.Unmeasured):
                M.measure(events, results, 660, 0)

    def test_killed_agent_leaving_a_result_is_unmeasured(self):
        with self.assertRaises(M.Unmeasured):
            M.measure([START], [400.0], 660, 143)


class ResultLineTest(unittest.TestCase):
    def test_only_finished_tool_calls_count(self):
        step = {"tool_name": "call_mcp_tool", "state": "ERROR"}
        call = {"type": "mcp_tool_call", "server": "nap"}
        for found, event, expected in (
                (M.claude_result, {"type": "user", "message": {"content": [{"type": "tool_result"}]}}, True),
                (M.claude_result, {"type": "user", "message": {"content": "text"}}, False),
                (M.codex_result, {"type": "item.completed", "item": call}, True),
                (M.codex_result, {"type": "item.started", "item": call}, False),
                (M.agy_result, {"event": "step_update", "step_update": step}, True),
                (M.agy_result, {"event": "step_update", "step_update": dict(step, tool_name="mcp_nap_nap_nap")}, True),
                (M.agy_result, {"event": "step_update", "step_update": dict(step, state="ACTIVE")}, False)):
            with self.subTest(event=event):
                self.assertEqual(M.is_result(json.dumps(event), found), expected)
        self.assertFalse(M.is_result("not json", M.codex_result))


class NapServerTest(unittest.TestCase):
    def setUp(self):
        self.out, self.log = io.StringIO(), io.StringIO()
        self.server = M.NapServer(self.out, self.log)

    def call(self, seconds):
        self.server.handle({"id": 1, "method": "tools/call", "params": {"name": "nap", "arguments": {"seconds": seconds}}})

    def events(self, count):
        until = time.monotonic() + 5
        while self.log.getvalue().count("\n") < count and time.monotonic() < until:
            time.sleep(0.01)
        return [json.loads(line)["event"] for line in self.log.getvalue().splitlines()]

    def test_answers_after_sleeping(self):
        self.call(0.01)
        self.assertEqual(self.events(2), ["start", "end"])

    def test_cancel_wakes_without_answer(self):
        self.call(60)
        self.events(1)
        self.server.handle({"method": "notifications/cancelled", "params": {"requestId": 1}})
        self.assertEqual(self.events(2), ["start", "cancel"])
        self.assertEqual(self.out.getvalue(), "")


if __name__ == "__main__":
    unittest.main()
