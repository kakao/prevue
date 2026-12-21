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


def build_turn(**changes):
    card = {"index": 0, "url": "/O-0.png?t=3", "ok": True, "sha": "c", "thumbSha": "ct"}
    base = dict(request=1000, finished=30000, saves=[{"file": "O.kt", "path": "/r/O.kt", "at": 5000}, {"file": "O.kt", "path": "/r/O.kt", "at": 12000}],
                cards=[card], boardFile="/r/O.kt", startShown={"/D-0.png": "d"},
                shown=[{"url": "/O-0.png?t=1", "at": 8000}, {"url": "/O-0.png?t=2", "at": 8500}, {"url": "/O-0.png?t=3", "at": 15000}],
                shas={"/O-0.png?t=1": "a", "/O-0.png?t=2": "a", "/O-0.png?t=3": "c"},
                calls=[{"name": E.MCP + "show", "at": 13000, "done": 16000, "failed": False, "imageShas": ["ct"]}],
                writeStarts=[{"at": 3000, "name": "Write"}])
    return dict(base, **changes)


class ProgressTest(unittest.TestCase):
    def test_progressive_alternates_pairs_and_keeps_the_default_single_run(self):
        self.assertEqual(list(E.build_cases(["order", "padding"], 1, "")), [("order", ""), ("padding", "")])
        self.assertEqual(list(E.build_cases(["order", "padding"], 1, "AB")),
                         [("order", "A"), ("order", "B"), ("padding", "A"), ("padding", "B")])
        self.assertEqual(list(E.build_cases(["order"], 2, "AB")), [("order", "B"), ("order", "A")])

    def test_observer_rotates_four_conditions_and_the_kill_run_is_d_only(self):
        self.assertEqual([c for _, c in E.build_cases(["order"], 1, "ABCD")], ["A", "B", "C", "D"])
        self.assertEqual([c for _, c in E.build_cases(["order"], 3, "ABCD")], ["C", "D", "A", "B"])
        args = lambda **k: mock.Mock(**{"progressive": False, "observer": False, "kill_observer": False, **k})
        self.assertEqual([E.conditions_of(args(observer=True)), E.conditions_of(args(progressive=True)),
                          E.conditions_of(args(kill_observer=True, observer=True)), E.conditions_of(args())], ["ABCD", "AB", "D", ""])

    def test_edits_count_calls_and_compile_failures_count_failed_reloads(self):
        got = E.progress(build_turn(calls=[{"name": name} for name in ("Write", "Read", "Edit")],
                                    log=[{"text": text} for text in ("reload [S.kt]: ok=false COMPILE error",
                                                                     "reload [S.kt]: ok=false RENDER", "show S.kt")]))
        self.assertEqual((got["edits"], got["compileFailures"], got["verify"]), (2, 1, None))

    def test_only_complete_pairs_in_the_same_record_task_and_round_are_compared(self):
        def entry(kind, n, record="one", failed=False):
            return dict(kind=kind, n=n, record=record), dict(problems=["failed"] if failed else [])
        good = [entry("order-B", 2), entry("order-A", 2)]
        others = [entry("order-A", 1), entry("order-B", 1, "two"), entry("coupon-B", 1),
                  entry("order-A", 3), entry("order-B", 3, failed=True)]
        self.assertEqual(E.paired_turns(others + good), (good, 4))
        plain = [entry("order", 1)]
        self.assertEqual(E.paired_turns(plain), (plain, 0))
        four = [entry(f"order-{c}", 1, "w") for c in "ABCD"]
        self.assertEqual(E.paired_turns(four + [entry("order-A", 2, "w"), entry("order-B", 2, "w")]), (four, 1))

    def test_progressive_requires_a_successful_complete_response_for_the_target_board(self):
        import json
        def result(at, **overrides):
            answer = {"exitCode": 0, "complete": True, "file": "/r/O.kt", **overrides}
            block = {"type": "tool_result", "content": json.dumps(answer)}
            return at, {"type": "user", "message": {"content": [block]}}
        events = [result(16000, complete=False), result(17000, file="/r/X.kt"), result(18000, exitCode=1), result(19000)]
        completed = E.board_completions(events, "/r/O.kt")
        self.assertEqual(completed, {19000})
        turn = build_turn()
        self.assertIsNone(E.progress(turn, completed=completed)["verify"])
        turn["calls"][0].update(done=19000, imageShas=[])
        self.assertEqual(E.progress(turn, completed=completed)["verify"], 18000)

    def test_comparison_separates_conditions_and_excludes_failed_runs(self):
        import io
        with mock.patch("sys.stdout", new_callable=io.StringIO) as output:
            E.comparison([({"kind": kind}, dict(E.progress(build_turn(calls=[])), tokens=tokens, problems=errors))
                          for kind, tokens, errors in [("order-A", 40, []), ("order-B", 10, []),
                                                       ("order-B", 20, []), ("order-B", 100, ["시간 초과"])]])
        self.assertIn("| order-A | - | 0 | 0 | 40 | 1/1 |", output.getvalue())
        self.assertIn("| order-B | - | 0 | 0 | 15 | 2/2 |", output.getvalue())


    def test_a_repeated_picture_is_one_change_linked_to_the_save_before_it(self):
        found = E.changes(build_turn())
        self.assertEqual([(c["at"], c["sha"], c["fromSave"]) for c in found], [(8000, "a", 0), (15000, "c", 1)])

    def test_same_pixels_in_new_bytes_are_not_a_change(self):
        turn = build_turn(pixels={"/O-0.png?t=1": "p", "/O-0.png?t=2": "p", "/O-0.png?t=3": "p"})
        self.assertEqual(len(E.changes(turn)), 1)

    def test_picture_already_on_screen_at_the_request_is_not_a_change(self):
        turn = build_turn(startShown={"/O-0.png": "a"})
        self.assertEqual([c["sha"] for c in E.changes(turn)], ["c"])

    def test_first_change_stall_verify_and_done_share_the_request_clock(self):
        got = E.progress(build_turn())
        self.assertEqual((got["firstChange"], got["longestStall"], got["verify"], got["done"], got["problems"]), (7000, 7000, 15000, 29000, []))
        self.assertEqual((got["firstWrite"], got["firstSave"], got["lastSave"], got["beforeLastEdit"]), (2000, 4000, 11000, 1))

    def test_tokens_add_every_message_and_cost_is_the_last_running_total(self):
        import json
        import tempfile
        delta = lambda out: {"type": "stream_event", "event": {"type": "message_delta", "usage": {"input_tokens": 1, "cache_read_input_tokens": 10, "output_tokens": out}}}
        events = [delta(5), {"type": "result", "total_cost_usd": 0.2}, delta(7), {"type": "result", "total_cost_usd": 0.5}]
        with tempfile.NamedTemporaryFile("w", suffix=".jsonl", delete=False) as trace:
            trace.write("".join(json.dumps({"at": i, "line": json.dumps(e)}) + "\n" for i, e in enumerate(events)))
        self.assertEqual(E.trace_usage(trace.name), {"tokens": 34, "outputTokens": 12, "cost": 0.5})
        os.unlink(trace.name)
        with self.assertRaises(SystemExit):
            E.trace_usage(trace.name)

    def test_screen_opened_before_anything_was_saved_is_not_work(self):
        shown = [{"url": "/T-0.png?t=1", "at": 2000}] + build_turn()["shown"]
        got = E.progress(build_turn(shown=shown, shas=dict(build_turn()["shas"], **{"/T-0.png?t=1": "t"})))
        self.assertEqual((got["firstChange"], got["changes"]), (7000, 2))

    def test_verification_is_a_check_after_the_last_save(self):
        early = {"name": E.MCP + "show", "at": 1500, "done": 2500, "failed": False, "imageShas": ["ct"]}
        self.assertIsNone(E.progress(build_turn(calls=[early]))["verify"])
        late = {"name": E.MCP + "wait", "at": 17000, "done": 18000, "failed": False, "imageShas": []}
        self.assertEqual(E.progress(build_turn(calls=[early, late]))["verify"], 17000)

    def test_no_change_is_unshown_and_the_whole_span_is_the_stall(self):
        got = E.progress(build_turn(shown=[], calls=[]))
        self.assertEqual((got["firstChange"], got["longestStall"]), (None, 29000))
        self.assertIn("표시 안 됨", got["problems"])

    def test_time_spent_waiting_for_the_reply_is_not_a_stall(self):
        got = E.progress(build_turn(shown=[], calls=[], firstResult=10000, replied=20000))
        self.assertEqual((got["longestStall"], got["asked"]), (19000, True))

    def test_failures_are_named_so_they_never_count_as_fast(self):
        self.assertEqual(E.progress(build_turn(saves=[], boardFile=None))["problems"], ["저장 없음"])
        self.assertIn("대상 미표시", E.progress(build_turn(boardFile="/r/D.kt"))["problems"])
        self.assertIn("시간 초과", E.progress(build_turn(error="시간 초과"))["problems"])
        self.assertIn("여백 미반영", E.progress(build_turn(scope={"applied": False, "otherLines": 0}))["problems"])

    def test_labels_give_the_first_picture_with_a_name_and_a_price(self):
        got = E.progress(build_turn(), {"a": ["title"], "c": ["title", "name", "price"]})
        self.assertEqual(got["firstContent"], 14000)

    def test_streamed_tool_starts_mark_when_writing_began(self):
        events = [(1, {"type": "stream_event", "event": {"type": "content_block_start", "content_block": {"type": "tool_use", "name": "Write"}}}),
                  (2, {"type": "stream_event", "event": {"type": "content_block_start", "content_block": {"type": "tool_use", "name": "Read"}}}),
                  (3, {"type": "assistant", "message": {"content": []}})]
        self.assertEqual(E.streamed_writes(events), [{"at": 1, "name": "Write"}])

    def test_padding_scope_sees_other_changed_lines(self):
        source = "import androidx.compose.ui.unit.dp\n" + E.PADDING % 24 + "\nval x = 1\n"
        with mock.patch.object(E, "SCREEN") as screen:
            screen.read_text.return_value = E.with_preview(source, 40)
            self.assertEqual(E.scope(source), {"applied": True, "otherLines": 0})
            screen.read_text.return_value = E.with_preview(source, 40).replace("val x = 1", "val x = 2")
            self.assertEqual(E.scope(source), {"applied": True, "otherLines": 2})
            screen.read_text.return_value = E.with_preview(source, 24)
            self.assertFalse(E.scope(source)["applied"])

    def test_main_final_picture_not_seen_before_the_late_turn_is_mixed(self):
        shown, shas = [{"url": "/O-0.png?t=1", "at": 5000}], {"/O-0.png?t=1": "a"}
        self.assertFalse(E.mixed(shown, shas, [{"url": "/O-0.png?t=1", "sha": "a"}], 1000))
        self.assertTrue(E.mixed(shown, shas, [{"url": "/O-0.png?t=2", "sha": "b"}], 1000))

    def test_only_lines_starting_with_the_marker_are_reports(self):
        self.assertEqual(E.reports_in("이상 없음"), [])
        self.assertEqual(E.reports_in("문제: 가격이 없다\n취향: 색이 진하다\n 문제: 버튼이 잘렸다"), ["문제: 가격이 없다", "문제: 버튼이 잘렸다"])

    def test_report_kinds_follow_when_the_main_received_them(self):
        notices = [{"at": 5000, "final": False, "cards": [{"shownAt": 4800}], "skipped": 2},
                   {"at": 9000, "final": False, "cards": [{"shownAt": 8900}], "skipped": 0},
                   {"at": 30000, "final": True, "cards": [], "skipped": 0}]
        replies = [{"at": 6000, "notice": 0, "reports": ["문제: 가격이 없다"]}, {"at": 9500, "notice": 1, "reports": []},
                   {"at": 9800, "notice": 1, "reports": ["문제: 버튼"]}, {"at": 31000, "notice": 2, "reports": ["문제: 여백"]}]
        forwarded = [{"at": 6010, "reply": 0, "received": 7000}, {"at": 9810, "reply": 2, "received": None}]
        turn = build_turn(observer={"notices": notices, "replies": replies, "forwarded": forwarded, "killed": None, "post": 3,
                                    "calls": [{"name": "Read", "failed": False}, {"name": "Write", "failed": True}]},
                          kind="1-order-D")
        got = E.observed(turn, {"reports": {"1-order-D#0": {"verdict": "맞음", "fixedBy": "c"}}})
        self.assertEqual([(i["kind"], i["verdict"]) for i in got["items"]], [("중간 개입", "맞음"), ("늦은 전달", None), ("사후 수정", None)])
        first = got["items"][0]
        self.assertEqual((first["shown"], first["observed"], first["reported"], first["received"], first["fixed"]), (3800, 4000, 5000, 6000, 14000))
        self.assertEqual((got["notices"], got["skipped"], got["middle"], got["after"], got["late"]), (2, 2, 1, 1, 1))
        later = dict(turn, postFix={"request": 30000, "finished": 40000, "saves": [{"at": 32000}], "shown": [{"url": "/O-0.png?t=9", "at": 33000}],
                                    "shas": {"/O-0.png?t=9": "c"}})
        self.assertEqual(E.observed(later, {"reports": {"1-order-D#0": {"verdict": "맞음", "fixedBy": "c"}}})["items"][0]["fixed"], 14000)
        self.assertEqual((got["writeAttempts"], got["writes"]), (1, 0))
        self.assertIsNone(E.observed(build_turn()))
        turn["observer"]["post"] = None
        self.assertEqual(E.observed(turn)["items"][2]["kind"], "남은 지적")
        turn["observer"]["forwarded"] = forwarded[:1]
        self.assertEqual(E.observed(turn)["items"][1]["kind"], "미전달")

    def test_relay_sends_only_the_latest_picture_while_the_observer_is_busy(self):
        import tempfile
        images = Path(tempfile.mkdtemp())
        for sha in "abc":
            (images / f"{sha}.png").write_bytes(b"x")
        watch = mock.Mock(shown=[], shas={}, pixels={}, saves=[{"at": 1500}])
        observer = mock.Mock(events=[])
        observer.send.side_effect = lambda content: (len(observer.events), 2000)
        main = mock.Mock(events=[])
        main.send.return_value = (0, 2610)
        with mock.patch.object(E.threading, "Thread"):
            relay = E.Relay(watch, observer, main, 1000, {}, images)
        watch.shown.append({"url": "/O-0.png?t=1", "at": 2000})
        watch.shas["/O-0.png?t=1"] = "a"
        relay.collect()
        relay.settle() and relay.notice()
        for n, sha in ((2, "b"), (3, "c")):
            watch.shown.append({"url": f"/O-0.png?t={n}", "at": 2000 + n})
            watch.shas[f"/O-0.png?t={n}"] = sha
            relay.collect()
            self.assertFalse(relay.settle())
        observer.events.append((2600, {"type": "result", "result": "문제: 가격이 없다"}))
        relay.settle() and relay.notice()
        self.assertEqual([[c["sha"] for c in n["cards"]] for n in relay.notices], [["a"], ["c"]])
        self.assertEqual(relay.notices[1]["skipped"], 1)
        watch.shown.append({"url": "/P-0.png?t=1", "at": 2700})
        watch.shas["/P-0.png?t=1"] = "a"
        observer.events.append((2650, {"type": "result", "result": "이상 없음"}))
        relay.settle()
        relay.asking = (len(observer.events), 1)
        watch.shown.append({"url": "/O-0.png?t=9", "at": 2800})
        watch.shas["/O-0.png?t=9"] = "b"
        relay.collect()
        self.assertEqual((sorted(relay.pending), relay.skipped), (["/O-0.png", "/P-0.png"], 0))
        main.send.assert_called_once_with("관찰자 보고: 문제: 가격이 없다")
        relay.working = False
        observer.events.append((2700, {"type": "result", "result": "문제: 버튼"}))
        relay.settle()
        self.assertEqual(main.send.call_count, 1)

    def test_image_tasks_send_the_picture_before_the_words(self):
        content = E.build_prompt("order")
        self.assertEqual([b["type"] for b in content], ["image", "text"])
        self.assertEqual(E.build_prompt("padding"), E.BUILD["padding"][0])


if __name__ == "__main__":
    unittest.main()
