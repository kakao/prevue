"""tools/edit_latency.py — 원기록을 시각으로 잇는 법, 옛 그림 판정, 집계. 실행: python3 -m unittest discover -s tests/cli"""

import base64
import hashlib
import os
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "tools"))
import edit_latency as E  # noqa: E402

RELOAD = "reload [S.kt]: ok=true detect=100ms wait=5ms compile=700ms task=0ms render=200ms total=900ms saveToScreen=1010ms "
NEW, OLD = "new", "old"


def turn(**changes):
    card = {"index": 0, "url": "/S-0.png?t=2", "ok": True, "sha": NEW, "thumbSha": "thumb"}
    base = dict(request=1000, finished=9000, saves=[{"file": "S.kt", "at": 3000}], cards=[card],
                shown=[{"url": "/S-0.png?t=1", "at": 3200}, {"url": "/S-0.png?t=2", "at": 4050}],
                shas={"/S-0.png?t=1": OLD, "/S-0.png?t=2": NEW}, log=[{"at": 4020, "text": RELOAD}],
                calls=[{"name": "Edit", "at": 2000, "done": 2100, "failed": False, "imageShas": []},
                       {"name": E.MCP + "wait", "at": 3100, "done": 4400, "failed": False, "imageShas": ["thumb"]}])
    return dict(base, **changes)


class MeasuredTest(unittest.TestCase):
    def test_body_edit_changes_expression_and_picture(self):
        source = "import androidx.compose.ui.unit.dp\n" + E.PADDING % 24
        self.assertEqual(E.body_edit(source, 24), E.with_preview(source))
        self.assertIn("top = (24 + 16).dp", E.body_edit(source, 40))
        self.assertEqual(E.measured(turn(kind="body", before=[NEW]))["problems"], ["그림이 안 바뀜"])

    def test_joins_seven_times_on_one_clock(self):
        row = E.measured(turn())
        self.assertEqual(row["at"], dict(request=1000, firstTool=2000, save=3000, built=3805, rendered=4010, shown=4050, agentImage=4400))
        self.assertEqual((row["requestToShown"], row["saveToShown"], row["path"], row["problems"]), (3050, 1050, "compile", []))

    def test_old_picture_on_screen_is_not_shown(self):
        row = E.measured(turn(shown=[{"url": "/S-0.png?t=1", "at": 3200}]))
        self.assertIsNone(row["requestToShown"])
        self.assertEqual(row["problems"], ["표시 안 됨"])

    def test_agent_that_only_got_old_pictures_is_counted_without_losing_the_display(self):
        calls = [{"name": E.MCP + "wait", "at": 3100, "done": 3300, "failed": False, "imageShas": [OLD]}]
        row = E.measured(turn(calls=calls))
        self.assertEqual((row["agentStale"], row["requestToImage"], row["requestToShown"]), (True, None, 3050))

    def test_agent_time_is_the_first_new_picture(self):
        late = [{"name": "Read", "at": 5000, "done": 5100, "failed": False, "imageShas": [sha]} for sha in (NEW, OLD)]
        row = E.measured(turn(calls=turn()["calls"] + late))
        self.assertEqual((row["at"]["agentImage"], row["agentStale"]), (4400, False))

    def test_edit_needs_a_save_and_a_changed_picture(self):
        self.assertEqual(E.measured(turn(kind="text", saves=[], log=[]))["problems"], ["저장 없음"])
        self.assertEqual(E.measured(turn(kind="padding", before=[NEW]))["problems"], ["그림이 안 바뀜"])
        self.assertEqual(E.measured(turn(kind="padding", before=[OLD]))["problems"], [])

    def test_picture_shown_before_the_last_save_does_not_count(self):
        row = E.measured(turn(saves=[{"file": "S.kt", "at": 3000}, {"file": "S.kt", "at": 4100}]))
        self.assertEqual(row["problems"], ["표시 안 됨"])

    def test_waits_for_every_card(self):
        second = {"index": 1, "url": "/T-0.png?t=2", "ok": True, "sha": "other", "thumbSha": None}
        row = E.measured(turn(cards=turn()["cards"] + [second], shown=turn()["shown"] + [{"url": "/T-0.png?t=2", "at": 4500}]))
        self.assertEqual(row["at"]["shown"], 4500)

    def test_request_without_save_has_no_save_times(self):
        row = E.measured(turn(saves=[], log=[]))
        self.assertIsNone(row["saveToShown"])
        self.assertEqual((row["at"]["save"], row["at"]["built"], row["requestToShown"]), (None, None, 3050))

    def test_fast_path_is_named(self):
        self.assertEqual(E.measured(turn(log=[{"at": 4020, "text": RELOAD + " literals"}]))["path"], "literals")

    def test_answer_that_ends_on_a_question_or_asks_with_the_tool_is_a_question(self):
        self.assertTrue(E.measured(turn(answer="리소스를 다시 읽을까요?\n\n- 진행"))["asked"])
        self.assertTrue(E.measured(turn(calls=turn()["calls"] + [{"name": "AskUserQuestion", "at": 5000}]))["asked"])
        self.assertFalse(E.measured(turn(answer="바꿨습니다. 뷰어: http://127.0.0.1:8870/?lang=ko"))["asked"])

    def test_calls_before_the_skill_or_the_first_prevue_tool_are_counted_in_a_conversations_first_request(self):
        calls = [{"name": n, "at": 1500 + i} for i, n in enumerate(["Grep", "Read", "Skill", "Edit"])] + turn()["calls"][1:]
        self.assertEqual(E.measured(turn(kind="create", calls=calls))["preSkill"], 2)
        self.assertEqual(E.measured(turn(kind="open"))["preSkill"], 1)
        self.assertEqual(E.measured(turn(kind="text", calls=calls))["preSkill"], 0)

    def test_show_that_failed_before_the_preview_was_saved_counts_only_when_creating(self):
        early = {"name": E.MCP + "show", "at": 1500, "done": 1600, "failed": True, "imageShas": []}
        calls = [early] + turn()["calls"]
        self.assertEqual(E.measured(turn(kind="create", calls=calls))["showBeforePreview"], 1)
        self.assertEqual(E.measured(turn(kind="open", calls=calls))["showBeforePreview"], 0)

    def test_edit_that_never_got_its_new_picture_misses_the_image(self):
        calls = turn()["calls"][:1]
        self.assertTrue(E.measured(turn(kind="text", calls=calls))["missedImage"])
        self.assertFalse(E.measured(turn(kind="text"))["missedImage"])
        self.assertFalse(E.measured(turn(kind="open", calls=calls))["missedImage"])

    def test_retry_is_the_same_tool_right_after_a_failure(self):
        calls = [{"name": "show", "at": 1, "failed": True}, {"name": "show", "at": 2, "failed": False}, {"name": "show", "at": 3}]
        row = E.measured(turn(calls=calls))
        self.assertEqual((row["failedCalls"], row["retries"]), (1, 1))


class ToolsTest(unittest.TestCase):
    def test_children_run_in_their_own_home_and_ports_whatever_the_shell_says(self):
        with mock.patch.dict(os.environ, PREVUE_HOME="/shared", PREVUE_PORT_BASE="8791", PREVUE_PORT="8800"):
            env = E.child_env()
        self.assertNotEqual(Path(env["PREVUE_HOME"]), Path.home() / ".prevue")
        self.assertEqual(env["PREVUE_HOME"], str(E.PREVUE_HOME))
        self.assertNotIn("PREVUE_PORT", env)
        self.assertIn(E.expected_port(), range(int(env["PREVUE_PORT_BASE"]), int(env["PREVUE_PORT_BASE"]) + 100))
        self.assertFalse(set(range(8791, 8891)) & set(range(E.PORT_BASE, E.PORT_BASE + 100)))

    def test_project_records_stay_where_prevue_keeps_them(self):
        self.assertEqual(E.PROJECTS, Path.home() / ".prevue/projects")

    def test_p90_is_the_ninth_of_ten(self):
        self.assertEqual(E.p90(range(1, 11)), 9)

    def test_summary_leaves_problem_samples_out_of_times(self):
        good = dict(layer="agent", kind="text", **E.measured(turn()))
        bad = dict(layer="agent", kind="text", **E.measured(turn(shown=[])))
        line = E.summary([good, bad])[0]
        for name in ("requestToShown", "saveToShown", "requestToImage", "requestToDone"):
            self.assertEqual((line["n"], line["problems"], line[name]["n"]), (2, 1, 1))

    def test_memory_after_each_request_is_summarized_with_problem_samples(self):
        rows = [dict(layer="script", kind="text", **E.measured(turn(memory={"rssMb": mb, "heapUsedMb": mb // 2, "heapMaxMb": 3072})))
                for mb in (900, 1000, 1400)]
        rows.append(dict(layer="script", kind="text", **E.measured(turn(shown=[], memory={"rssMb": 1100, "heapUsedMb": 550}))))
        rows.append(dict(layer="script", kind="text", **E.measured(turn())))
        line = E.summary(rows)[0]
        self.assertEqual(line["rssMb"], {"n": 4, "median": 1050, "max": 1400})
        self.assertEqual(line["heapMb"], {"n": 4, "median": 525, "max": 700})

    def test_removes_only_named_previews(self):
        text = "@Preview(a = 1)\n@Composable\nfun A() = T { }\n\n@Preview\n@Composable\nfun B() = T { }\n"
        self.assertEqual(E.without_previews(text, ["A"]), "\n@Preview\n@Composable\nfun B() = T { }\n")
        with self.assertRaises(ValueError):
            E.without_previews(text, ["C"])

    def test_calls_take_picture_bytes_and_failures(self):
        data = base64.b64encode(b"png").decode()
        use = lambda i, name: {"type": "tool_use", "id": i, "name": name, "input": {}}
        result = lambda i, content: {"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": i, "content": content}]}}
        events = [(0, {"type": "system", "message": "text"}), (1, {"type": "assistant", "message": {"content": [use("a", "show"), use("b", "Read"), use("c", "show")]}}),
                  (2, result("a", [{"type": "text", "text": '{"exitCode": 1}'}])),
                  (3, result("b", [{"type": "image", "source": {"data": data}}])),
                  (4, result("c", [{"type": "image", "source": {"data": data}}]))]
        calls = E.calls_of(events, {"b": "file"})
        self.assertEqual([c["failed"] for c in calls], [True, False, False])
        self.assertEqual([c["imageShas"] for c in calls], [[], ["file"], [hashlib.sha256(b"png").hexdigest()]])


if __name__ == "__main__":
    unittest.main()
