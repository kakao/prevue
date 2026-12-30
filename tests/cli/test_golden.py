import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import Mock, patch

from cli_source import sdk_argv
from clients.agent.commands import show
from clients.agent.contract import validate
from clients.agent.discovery import Target
from clients.agent.reply import respond
from test_lang import ClientCase
from test_plan import P
from test_seat import ServerSeat, SlowServer
from launcher import auth
from launcher import prevue_background as B

ROOT = Path(__file__).resolve().parents[2]
PLUGIN = ROOT / "plugin"
CONTRACT = ROOT / "src/server/app/src/test/contract"
GOLDEN = Path(__file__).resolve().parent / "golden"
UPDATE = os.environ.get("PREVUE_GOLDEN_UPDATE") == "1"


def contract(name):
    with open(CONTRACT / (name + ".json"), encoding="utf-8") as f:
        recorded = json.load(f)
    return recorded["status"], recorded["example"]


class Golden:
    def normalized(self, value):
        if isinstance(value, dict):
            return {k: "<jdk>" if k in ("gradleJdk", "gradleJdkFrom") and v else "<s>" if k == "elapsedSeconds" else self.normalized(v)
                    for k, v in value.items()}
        if isinstance(value, list):
            return [self.normalized(v) for v in value]
        if isinstance(value, str):
            for real, mark in ((os.path.realpath(self.tmp.name), "<tmp>"), (self.tmp.name, "<tmp>"), (str(PLUGIN), "<plugin>")):
                value = value.replace(real, mark)
            value = re.sub(r"<tmp>/tmp[^/]+", "<tmp>/<case>", value)
            value = re.sub(r"/\.prevue/projects/[^/]+/", "/.prevue/projects/<key>/", value)
            return re.sub(r"127\.0\.0\.1:\d+", "127.0.0.1:<port>", value)
        return value

    def check(self, scenario, out, code):
        got = {"exit": code, "stdout": self.normalized(out)}
        path = GOLDEN / (scenario + ".json")
        if UPDATE:
            GOLDEN.mkdir(exist_ok=True)
            path.write_text(json.dumps(got, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        self.assertTrue(path.exists(), "골든이 없다 — PREVUE_GOLDEN_UPDATE=1 로 뜬다: " + scenario)
        self.assertEqual(json.loads(path.read_text(encoding="utf-8")), got, scenario)
        self.assertEqual(out.get("exitCode"), code, scenario)


class ContractServer(SlowServer):
    replies = {}
    bodies = []

    def signed(self, data):
        challenge, _, proof = self.headers.get("X-Prevue-Proof", "").partition(":")
        if getattr(self, "issued", None) != ("GET", "/server", challenge):
            return False
        prefix = f"request\n{self.server.server_port}\n{challenge}\n{self.command}\n{self.path}\n"
        return proof == auth.sign(self.server.key, prefix, data)

    def do_GET(self):
        if self.path != "/status" or int(self.headers.get("Content-Length", 0)) or not self.signed(b""):
            self.send_error(404)
            return
        self.reply(type(self).status)

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        if not self.signed(body):
            self.send_error(401)
            return
        type(self).bodies.append((self.path, json.loads(body or b"{}")))
        status, example = type(self).replies.get(self.path, (404, {"ok": False}))
        data = json.dumps(example, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


class ServerGolden(Golden, ServerSeat):
    handler = ContractServer

    def setUp(self):
        ContractServer.replies, ContractServer.bodies = {}, []
        super().setUp()

    def run_client(self, name, **arguments):
        env = dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        for variable in ("PREVUE_LANG", "ANTIGRAVITY_AGENT", "PREVUE_DETAIL", "PREVUE_BY"):
            env.pop(variable, None)
        p = subprocess.run(sdk_argv(name, arguments), capture_output=True, text=True, cwd=self.r.root, env=env)
        return json.loads(p.stdout), p.returncode

    def scenario(self, name, replies, tool, **arguments):
        ContractServer.replies = {path: contract(c) for path, c in replies.items()}
        out, code = self.run_client(tool, **arguments)
        self.check(name, out, code)
        return out

    def test_wait_의_네_갈래(self):
        for name, c in (("wait-done", "wait"), ("wait-interactive", "wait.interactive"),
                        ("wait-compile", "wait.compile-failure"), ("wait-timeout", "wait.timeout")):
            with self.subTest(name):
                ContractServer.bodies.clear()
                self.scenario(name, {"/wait": c}, "wait", files=[self.file])
                self.assertEqual(ContractServer.bodies, [("/wait", {"files": [self.file], "timeout": 50, "by": "agent"})])

    def test_busy_status_and_touch_replies_keep_the_server_verdict(self):
        ContractServer.status.update(busy=True, exitCode=0)
        out, code = self.run_client("status", project=self.r.root)
        self.assertEqual((code, out), (0, ContractServer.status))
        for name, extra in (("touch", {}), ("touch.no-settle", {"noSettle": True})):
            with self.subTest(name):
                ContractServer.replies = {"/touch": contract(name)}
                args = dict(x=10, y=10, action="tap", **extra)
                out, code = self.run_client("touch", project=self.r.root, lang="ko", **args)
                self.assertEqual(ContractServer.bodies, [("/touch", dict(args, by="agent"))])
                ContractServer.bodies.clear()
                self.assertEqual((code, out), (0, contract(name)[1]))

    def test_show_는_보드를_다_그린_wait_모양이고_한도를_넘긴다(self):
        out = self.scenario("show-file", {"/show": "show.file"}, "show", target=self.file, timeout=7)
        self.assertEqual(out["outcome"], "BoardDone")
        self.assertEqual(ContractServer.bodies, [("/show", {"target": self.file, "timeout": 7, "by": "agent"})])
        self.assertEqual("cards", list(out)[-1])
        self.assertNotIn("thumb", out["cards"][0])
        self.assertNotIn("tree", out["cards"][0])
        self.assertIn("changed", out["cards"][0])

    def test_detail_를_주면_서버에_그대로_묻는다(self):
        for command in ("show", "wait"):
            with self.subTest(command):
                ContractServer.bodies.clear()
                ContractServer.replies = {"/" + command: contract("wait.detail")}
                out, code = self.run_client(command, detail=True, **({"target": self.file} if command == "show" else {"files": [self.file]}))
                self.assertEqual(code, 0)
                self.assertTrue(ContractServer.bodies[0][1]["detail"])
                self.assertLessEqual({"image", "thumb", "tree", "changed"}, set(out["cards"][0]))

    def test_show_의_기본_한도는_50초다(self):
        self.scenario("show-file", {"/show": "show.file"}, "show", target=self.file)
        self.assertEqual([("/show", 50)], [(p, b.get("timeout")) for p, b in ContractServer.bodies])

    def test_reload_render_card(self):
        for name, path, c, args in (("reload-done", "/reload", "reload", ("reload", {"files": [self.file]})),
                                    ("reload-compile", "/reload", "reload.compile-failure", ("reload", {"files": [self.file]})),
                                    ("render-done", "/render", "render", ("render", {})),
                                    ("card-redrawn", "/card", "card.force", ("card", {"index": 1, "force": True}))):
            with self.subTest(name):
                self.scenario(name, {path: c}, args[0], **args[1])


class AutoStart(unittest.TestCase):
    TARGET = Target("9001", "repo")

    def execution(self, started):
        execution = Mock()
        execution.needs_start.side_effect = [True, False]
        execution.start.return_value = respond(started, started.get("exitCode", 0)), self.TARGET._replace(port="9002")
        execution.request.return_value = respond({"ok": True, "tab": "opened", "board": None, "image": "/image.png"})
        execution.viewer.return_value = "v"
        return execution

    def show(self, execution, **given):
        return show(execution, self.TARGET, validate("show", given))

    def test_show_hands_over_what_the_start_already_drew(self):
        drawn = {"ok": True, "outcome": "BoardDone", "exitCode": 0, "tab": "opened", "viewer": "v", "opened": False, "cards": [], "preparationViewer": "p"}
        for more in ({}, {"params": {}}, {"index": 4}, {"params": {"theme": "dark"}}, {"index": 4, "params": {"theme": "dark"}}):
            with self.subTest(more):
                execution = self.execution(drawn)

                data = json.loads(self.show(execution, target="/project/Preview.kt", **more).text)

                execution.request.assert_not_called()
                self.assertEqual(list(data), ["ok", "outcome", "exitCode", "tab", "viewer", "started", "opened", "cards"])
                self.assertEqual((data["started"], data["opened"]), (True, False))

    def test_an_error_after_the_start_is_the_answer_and_still_gives_the_viewer_it_started(self):
        refused = {"ok": False, "outcome": "Failed", "exitCode": 1, "error": "no @Preview", "opened": False}
        execution = self.execution(dict(refused, viewer="v", preparationViewer="p"))

        result = self.show(execution, target="/project/Preview.kt")

        execution.request.assert_not_called()
        self.assertEqual((json.loads(result.text), result.code), (dict(refused, viewer="v", started=True), 1))

    def test_a_start_without_a_verdict_is_asked_once_more_on_its_own_port(self):
        execution = self.execution({"ok": False, "error": "still starting", "opened": False})
        execution.request.return_value = respond({"ok": False, "outcome": "Failed", "exitCode": 1, "error": "no card 9"}, 1)

        result = self.show(execution, target="/project/Preview.kt", index=9)

        (target, command, given), = [call.args for call in execution.request.call_args_list]
        self.assertEqual((target.port, command, given["index"]), ("9002", "show", 9))
        self.assertEqual((json.loads(result.text), result.code), ({"ok": False, "outcome": "Failed", "exitCode": 1, "error": "no card 9",
                                                                   "viewer": "v", "started": True, "opened": False}, 1))

    def test_a_start_the_authentication_rejects_asks_nothing_more(self):
        execution = self.execution({"ok": False, "authenticationFailed": True})
        self.assertTrue(json.loads(self.show(execution, target="/project/Preview.kt").text)["authenticationFailed"])
        execution.request.assert_not_called()

    def test_show_by_name_on_a_running_server_gives_the_viewer(self):
        execution = self.execution({})
        execution.needs_start.side_effect = None
        execution.needs_start.return_value = False
        self.assertEqual(json.loads(self.show(execution, target="a.AKt.APreview").text)["viewer"], "v")
        execution.seats.mark_recent.assert_called_once_with("repo", "9001")

    def test_a_start_that_failed_is_the_answer(self):
        execution = self.execution({"ok": False, "error": "The server didn't start"})
        execution.needs_start.side_effect = [True, True]
        self.assertEqual(json.loads(self.show(execution, target="/project/Preview.kt").text)["error"], "The server didn't start")

    def test_a_start_by_name_that_failed_is_the_answer(self):
        execution = self.execution({"ok": False, "exitCode": 3, "error": "The server didn't start", "log": "/server.log"})
        execution.request.return_value = respond({"ok": False, "error": "No server", "server": False}, 3)
        execution.needs_start.side_effect = None
        execution.needs_start.return_value = False
        with tempfile.TemporaryDirectory() as root, patch("clients.agent.commands.preview_names.find", return_value={"a.AKt.APreview": "/A.kt"}):
            Path(root, "gradlew").touch(0o755)
            reply = self.show(execution, target="APreview", project=root)
        self.assertEqual((reply.code, json.loads(reply.text)),
                         (3, {"ok": False, "exitCode": 3, "error": "The server didn't start", "log": "/server.log"}))


class PrepareGolden(Golden, ClientCase):
    def test_준비가_안_됐으면_show_가_승인을_묻는다(self):
        out, code = self.run_client("show", target=self.file)
        self.check("show-approve", out, code)
        self.assertEqual(out["nextCall"]["tool"], "setup")
        self.assertEqual(out["nextCall"]["arguments"], {"background": True})

    def test_doctor_는_다음과_그다음을_구조로_싣는다(self):
        out, code = self.run_client("doctor", file=self.file)
        self.check("doctor-approve", out, code)

    def running(self, command):
        sleeper = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"], start_new_session=True)
        self.addCleanup(lambda: sleeper.poll() is None and os.killpg(sleeper.pid, signal.SIGKILL))
        prevue = os.path.join(self.home, ".prevue")
        record = os.path.join(prevue, "setup-preparing.json") if command == "setup" else \
            os.path.join(prevue, "projects", P.repo_key(self.r.root), "preparing.json")
        os.makedirs(os.path.dirname(record), exist_ok=True)
        with open(record, "w") as f:
            json.dump({"command": command, "started": time.time(), "pid": sleeper.pid,
                       "log": os.path.join(os.path.dirname(record), command + "-background.log"), "root": str(PLUGIN)}, f)

    def test_준비가_도는_동안의_doctor_show_warmup(self):
        self.running("setup")
        self.running("warmup")
        out, code = self.run_client("doctor", file=self.file)
        self.check("doctor-preparing", out, code)
        self.assertEqual(out["missing"], ["preparing", "server"])
        out, code = self.run_client("show", target=self.file, timeout=1)
        self.check("show-preparing", out, code)
        self.assertEqual(out["outcome"], "Preparing")
        out, code = self.run_client("warmup", file=self.file)
        self.check("warmup-preparing", out, code)
        self.assertEqual(out["outcome"], "Preparing")

    def test_백그라운드_warmup_은_Started_로_돌아온다(self):
        record = os.path.join(self.home, ".prevue", "projects", P.repo_key(self.r.root), "preparing.json")
        self.addCleanup(B.stop, [record])
        out, code = self.run_client("warmup", file=self.file, background=True)
        self.check("warmup-started", out, code)
        self.assertEqual((out["outcome"], out["nextCall"]["tool"]), ("Started", "show"))

    def test_모듈을_못_정하면_고를_칸을_비운다(self):
        self.r = self.repo(":app", ":wear")
        os.chmod(os.path.join(self.r.root, "gradlew"), 0o755)
        p = subprocess.run(sdk_argv("warmup", {}), capture_output=True, text=True, cwd=self.r.root,
                           env=dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"), PREVUE_JDK=self.jdk,
                                    ANDROID_HOME=self.sdk))
        out = json.loads(p.stdout)
        self.check("warmup-choose-module", out, p.returncode)
        self.assertEqual(out["outcome"], "NeedsChoice")
        self.assertEqual(out["nextCall"]["choose"], "module")
        self.assertNotIn("module", out["nextCall"]["arguments"])


if __name__ == "__main__":
    unittest.main()
