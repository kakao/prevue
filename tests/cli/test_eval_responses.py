import json
import os
from pathlib import Path
import subprocess
import sys

from cli_source import copy_client, drawn_call
from clients.sdk.commands import addressed
from test_plan import Case, P

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import skill_eval_common  # noqa: E402


class EvalResponses(Case):
    def setUp(self):
        super().setUp()
        self.plugin = Path(self.tmp.name) / "plugin"
        copy_client(self.plugin)
        self.cli = self.plugin / "bin/prevue"
        skill_eval_common.install_fake(str(self.plugin))

    def invoke(self, scenario, command, file, *args):
        result = subprocess.run(
            [str(self.cli), command, file, *args], capture_output=True, text=True,
            cwd=self.tmp.name,
            env=dict(os.environ, PATH=str(self.cli.parent) + os.pathsep + os.environ["PATH"], EVAL_PREVUE_SCENARIO=scenario, EVAL_PREVUE_PERMITTED="1", TMPDIR=self.tmp.name),
        )
        return json.loads(result.stdout), result.returncode

    def test_previews_of_matches_the_server_answer(self):
        actual, code = self.invoke("ready", "previews", "--of", "Nope")
        self.assertEqual((actual, code), (self.recorded("previews.of.none"), 1))

    def recorded(self, name):
        return json.loads((ROOT / "src/server/app/src/test/contract" / (name + ".json")).read_text(encoding="utf-8"))["example"]

    def test_the_loop_board_has_the_shape_the_server_gives(self):
        for name, args in (("wait", ()), ("wait.detail", ("--detail",))):
            with self.subTest(name):
                actual, _ = self.invoke("four-cards", "wait", str(Path(self.tmp.name) / "A.kt"), *args)
                expected = self.recorded(name)
                self.assertEqual([key for key in actual if key != "viewer"], list(expected))
                self.assertEqual([key for key in actual["cards"][0] if key != "label"], list(expected["cards"][0]))

    def test_a_board_with_old_images_is_settled_by_the_second_wait(self):
        file = str(Path(self.tmp.name) / "A.kt")
        first, code = self.invoke("interactive-card", "wait", file)
        self.assertEqual([key for key in first if key != "viewer"], list(self.recorded("wait.interactive")))
        self.assertEqual((code, first["exitCode"], first["ok"], first["complete"]), (1, 1, True, False))
        second, code = self.invoke("interactive-card", "wait", file)
        self.assertEqual((code, second["complete"]), (0, True))

    def test_preparation_commands_and_questions_match_the_real_cli(self):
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
                    actual, code = self.invoke(scenario, command, file)
                    self.assertEqual(code, 3)
                    for key in ("ask", "options", "nextCall", "thenCall"):
                        self.assertEqual(actual.get(key), expected.get(key), (scenario, command, key))
                    for key in ("next", "then"):
                        self.assertEqual(actual.get(key), drawn_call(expected, key) if key + "Call" in expected else None, (scenario, command, key))
                    self.assertEqual(actual["exitCode"], 3)
                    self.assertEqual(actual.get("outcome"),
                                     None if command == "doctor" else "NeedsChoice" if choosing else "NeedsApproval")

    def test_warmup_show_completes_the_preview_without_another_start(self):
        for scenario in ("unready", "first-install", "choose-app"):
            with self.subTest(scenario=scenario):
                file = str(Path(self.tmp.name) / (scenario + ".kt"))
                response, code = self.invoke(scenario, "warmup", file, "--show", "--no-open")
                self.assertEqual(code, 0)
                self.assertTrue(response["ok"])
                self.assertEqual(response["file"], file)
                self.assertTrue(response["complete"])
                self.assertEqual(len(response["cards"]), 4)
                self.assertIn("viewer", response)
                self.assertIn("preparationViewer", response)
                self.assertFalse(response["opened"])
                self.assertEqual(response["preparation"]["module"], ":app")
                self.assertNotIn("next", response)
                ready, code = self.invoke(scenario, "show", file)
                self.assertEqual(code, 0)
                self.assertTrue(ready["complete"])

    def test_background_preparation_starts_and_show_draws_after_it(self):
        for scenario in ("unready", "first-install", "choose-app"):
            with self.subTest(scenario=scenario):
                file = str(Path(self.tmp.name) / ("bg-" + scenario + ".kt"))
                if scenario == "first-install":
                    started, code = self.invoke(scenario, "setup", "--background")
                    self.assertEqual((code, started["outcome"], started["preparing"][0]["command"]), (0, "Started", "setup"))
                    self.assertNotIn("nextCall", started)
                response, code = self.invoke(scenario, "warmup", file, "--background")
                self.assertEqual((code, response["outcome"], response["nextCall"]), (0, "Started", {"tool": "show", "arguments": {"target": file}}))
                ready, code = self.invoke(scenario, "show", file)
                self.assertEqual(code, 0)
                self.assertTrue(ready["complete"])

    def test_standalone_warmup_still_returns_the_next_start_command(self):
        response, code = self.invoke("unready", "warmup", "/repo/Standalone.kt")
        self.assertEqual(code, 0)
        self.assertTrue(response["next"].startswith("prevue start "))
        self.assertNotIn("preparationViewer", response)
        self.assertNotIn("cards", response)

    def test_the_shell_and_the_tools_leave_the_same_call_record(self):
        repo = Path(self.tmp.name) / "repo"
        repo.mkdir()
        (repo / "settings.gradle.kts").touch()
        file = str(repo / "Screen.kt")
        Path(file).touch()
        calls = ((["wait", file], "wait", {"files": [file]}),
                 (["card", "3", "--force", "--project", str(repo)], "card", {"index": 3, "force": True, "project": str(repo)}),
                 (["previews", "--of", "Badge", "--project", str(repo)], "previews", {"of": "Badge", "project": str(repo)}),
                 (["warmup", file, "--background", "--lang", "ko"], "warmup", {"file": file, "lang": "ko"}))
        env = dict(os.environ, EVAL_PREVUE_SCENARIO="ready", EVAL_PREVUE_PERMITTED="1", TMPDIR=self.tmp.name)
        records = {}
        for side in ("shell", "tools"):
            env["EVAL_PREVUE_LOG"] = str(Path(self.tmp.name) / (side + ".log"))
            for words, name, arguments in calls:
                request = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": arguments}}) + "\n"
                argv = [str(self.cli), *words] if side == "shell" else ["sh", str(self.cli.with_name("prevue-mcp"))]
                done = subprocess.run(argv, input=None if side == "shell" else request, capture_output=True, text=True, cwd=repo, env=env)
                self.assertEqual(done.returncode, 0, done.stderr)
            records[side] = Path(env["EVAL_PREVUE_LOG"]).read_text().splitlines()
        self.assertEqual(records["shell"], records["tools"])
        self.assertEqual(records["tools"], ["wait %s --timeout 50" % file, "card 3 --force", "previews --of Badge", "warmup %s --background" % file])
