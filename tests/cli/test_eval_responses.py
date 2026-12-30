import json
import os
from pathlib import Path
import subprocess
import sys

from cli_source import copy_client
from clients.agent.commands import addressed
from test_plan import Case, P

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import skill_eval_common  # noqa: E402


class EvalResponses(Case):
    def setUp(self):
        super().setUp()
        self.plugin = Path(self.tmp.name) / "plugin"
        copy_client(self.plugin)
        skill_eval_common.install_fake(str(self.plugin))
        fixtures = self.plugin / "fixtures"
        fixtures.mkdir()
        skill_eval_common.fixtures(fixtures)
        self.log = Path(self.tmp.name) / "calls.log"

    def request(self, scenario, command, **arguments):
        message = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": command, "arguments": arguments}}
        result = subprocess.run(
            ["sh", str(self.plugin / "bin/prevue-mcp")], input=json.dumps(message) + "\n",
            capture_output=True, text=True, cwd=self.tmp.name, check=True,
            env=dict(os.environ, EVAL_PREVUE_SCENARIO=scenario, EVAL_PREVUE_LOG=str(self.log), TMPDIR=self.tmp.name),
        )
        return json.loads(result.stdout)["result"]

    def invoke(self, scenario, command, **arguments):
        result = self.request(scenario, command, **arguments)
        self.assertFalse(result["isError"], str(result)[:300])
        data = json.loads(result["content"][0]["text"])
        self.assertNotIn("next", data)
        self.assertNotIn("then", data)
        return data, data["exitCode"]

    def test_open_reports_when_the_browser_could_not_launch(self):
        opened, _ = self.invoke("ready", "open", project=self.tmp.name)
        blocked, _ = self.invoke("not-opened", "open", project=self.tmp.name)
        self.assertNotIn("opened", opened)
        self.assertFalse(blocked["opened"])
        self.assertEqual(opened["viewer"], blocked["viewer"])

    def test_only_a_blocked_browser_requires_open_after_show(self):
        cases = ("entry-trigger", "find-by-composable", "warmup-not-direct", "landing-through-warmup", "agy-mcp", "not-opened")
        dirs = [ROOT / "tests/evals" / folder for folder in ("cases", "agy-cases", "codex-cases")]
        for name in cases:
            with self.subTest(case=name):
                case = skill_eval_common.load_case(name, dirs)
                scenario = case["head"]["env"]["EVAL_PREVUE_SCENARIO"]
                blocked = name == "not-opened"
                self.log.write_text("")
                folder = Path(self.tmp.name) / name
                folder.mkdir()
                args = {"target": str(folder / "Screen.kt")}
                if name == "find-by-composable":
                    self.invoke(scenario, "previews", of="Badge", project=self.tmp.name)
                    args = {"target": "demo.home.HomePreviewsKt.BadgeRowPreview", "project": self.tmp.name}
                if scenario == "unready":
                    self.invoke(scenario, "show", **args)
                    self.invoke(scenario, "warmup", file=args["target"], background=True)

                def passes():
                    trace = {"prevue_log": self.log.read_text()}
                    return all(skill_eval_common.grade(g, trace, None)["pass"] for g in case["graders"] if g["type"] == "regex")

                self.assertFalse(passes())
                shown, _ = self.invoke(scenario, "show", **args)
                self.assertEqual(shown.get("opened") is False, blocked)
                self.assertEqual(passes(), not blocked)
                self.invoke(scenario, "open", project=self.tmp.name)
                self.assertEqual(passes(), blocked)

    def test_previews_of_matches_the_server_answer(self):
        actual, code = self.invoke("ready", "previews", of="Nope", project=self.tmp.name)
        self.assertEqual((actual, code), (self.recorded("previews.of.none"), 1))

    def recorded(self, name):
        return json.loads((ROOT / "src/server/app/src/test/contract" / (name + ".json")).read_text(encoding="utf-8"))["example"]

    def test_the_loop_board_has_the_shape_the_server_gives(self):
        for name, detail in (("wait", False), ("wait.detail", True)):
            with self.subTest(name):
                actual, _ = self.invoke("four-cards", "wait", files=[str(Path(self.tmp.name) / "A.kt")], detail=detail)
                expected = self.recorded(name)
                self.assertEqual([key for key in actual if key != "viewer"], list(expected))
                self.assertEqual([key for key in actual["cards"][0] if key != "label"], list(expected["cards"][0]))

    def test_a_board_with_old_images_is_settled_by_the_second_wait(self):
        file = str(Path(self.tmp.name) / "A.kt")
        first, code = self.invoke("interactive-card", "wait", files=[file])
        self.assertEqual([key for key in first if key != "viewer"], list(self.recorded("wait.interactive")))
        self.assertEqual((code, first["exitCode"], first["ok"], first["rendered"], first["fresh"]), (1, 1, False, True, False))
        second, code = self.invoke("interactive-card", "wait", files=[file])
        self.assertEqual((code, second["fresh"]), (0, True))

    def test_preparation_calls_and_questions_match_the_planner(self):
        for scenario in ("unready", "first-install", "choose-app"):
            with self.subTest(scenario=scenario):
                choosing = scenario == "choose-app"
                repo = self.repo(":app", ":wear", ":core:ui") if choosing else self.repo(":app")
                module = ":core:ui" if choosing else ":app"
                file = repo.src(module)
                repo.built(module, "debug")
                repo.apk(":app", "debug")
                if choosing:
                    repo.apk(":wear", "debug")
                response, _ = P.doctor(*repo.plan(module, file, toolchain=scenario != "first-install"),
                                       False, "", file, "", False, "", os.environ)
                for slot in (response[key] for key in ("nextCall", "thenCall") if key in response):
                    addressed(slot, response["repo"], "")
                for command in ("show", "doctor", "wait"):
                    expected = response
                    args = {"show": {"target": file}, "doctor": {"file": file}, "wait": {"files": [file]}}
                    actual, code = self.invoke(scenario, command, **args[command])
                    self.assertEqual(code, 3)
                    for key in ("ask", "options", "nextCall", "thenCall"):
                        self.assertEqual(actual.get(key), expected.get(key), (scenario, command, key))
                    self.assertEqual(actual["exitCode"], 3)
                    self.assertEqual(actual.get("outcome"),
                                     None if command == "doctor" else "NeedsChoice" if choosing else "NeedsApproval")

    def test_background_preparation_starts_and_show_draws_after_it(self):
        for scenario in ("unready", "first-install", "choose-app"):
            with self.subTest(scenario=scenario):
                file = str(Path(self.tmp.name) / ("bg-" + scenario + ".kt"))
                if scenario == "first-install":
                    started, code = self.invoke(scenario, "setup")
                    self.assertEqual((code, started["outcome"], started["preparing"][0]["command"]), (0, "Started", "setup"))
                    self.assertNotIn("nextCall", started)
                response, code = self.invoke(scenario, "warmup", file=file)
                self.assertEqual((code, response["outcome"], response["nextCall"]), (0, "Started", {"tool": "show", "arguments": {"target": file}}))
                ready, code = self.invoke(scenario, "show", target=file)
                self.assertEqual(code, 0)
                self.assertTrue(ready["fresh"])

    def test_denial_is_a_tool_error_and_only_one_attempt_passes(self):
        self.assertFalse((self.plugin / "bin/prevue").exists())
        file = str(Path(self.tmp.name) / "Screen.kt")
        graders = skill_eval_common.load_case("denied", [skill_eval_common.CASES])["graders"]
        for count in range(3):
            if count:
                result = self.request("denied", "show", target=file)
                self.assertTrue(result["isError"])
                self.assertIn("denied permission", result["content"][0]["text"])
            trace = {"prevue_log": self.log.read_text() if count else ""}
            passed = all(skill_eval_common.grade(g, trace, None)["pass"] for g in graders if g["type"] == "regex")
            self.assertEqual(passed, count == 1)

    def test_wait_returns_images_only_after_a_successful_compile(self):
        file = Path(self.tmp.name) / "Screen.kt"
        for broken in (False, True, False):
            file.write_text("Modifier.padding(8.dp)")
            result = self.request("edit-loop", "wait", files=[str(file)])
            self.assertFalse(result["isError"])
            data = json.loads(result["content"][0]["text"])
            self.assertEqual(data["outcome"], "CompileFailed" if broken else "BoardDone")
            self.assertEqual(any(item["type"] == "image" for item in result["content"]), not broken)

    def test_logged_arguments_are_structured_and_preserve_paths_with_spaces(self):
        file = str(Path(self.tmp.name) / "A B.kt")
        self.invoke("ready", "wait", files=[file])
        tool, data = self.log.read_text().split(" ", 1)
        self.assertEqual(tool, "wait")
        self.assertEqual(json.loads(data)["arguments"]["files"], [file])

    def test_wait_evidence_depends_on_the_file_at_call_time(self):
        repo = Path(self.tmp.name)
        (repo / "settings.gradle.kts").touch()
        source = repo / "app/src/main/kotlin/Screen.kt"
        source.parent.mkdir(parents=True)
        case = skill_eval_common.load_case("wait-after-edit", [skill_eval_common.CASES])
        grader = next(g for g in case["graders"] if g["name"] == "waited-for-the-edit")
        for padding in (16, 8):
            source.write_text(f"Modifier.padding({padding}.dp)")
            self.invoke("ready", "wait", files=[str(source)])
            trace = {"prevue_log": self.log.read_text()}
            self.assertEqual(skill_eval_common.grade(grader, trace, None)["pass"], padding == 8)
