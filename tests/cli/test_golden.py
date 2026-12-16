import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import time
import unittest
from unittest.mock import Mock

from cli_source import CLI
from clients.cli.commands import show
from clients.sdk.client import respond
from clients.sdk.contract import parse
from test_lang import CliCase
from test_plan import P, installed_path
from test_seat import ServerSeat, SlowServer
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

    def do_GET(self):
        if self.path != "/status":
            self.send_error(404)
            return
        self.reply(type(self).status)

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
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

    def run_cli(self, *args):
        env = dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"), PATH=installed_path())
        for name in ("PREVUE_LANG", "ANTIGRAVITY_AGENT", "PREVUE_MCP", "PREVUE_DETAIL"):
            env.pop(name, None)
        p = subprocess.run([str(CLI), *args], capture_output=True, text=True, cwd=self.r.root, env=env)
        return json.loads(p.stdout), p.returncode

    def scenario(self, name, replies, *args):
        ContractServer.replies = {path: contract(c) for path, c in replies.items()}
        out, code = self.run_cli(*args)
        self.check(name, out, code)
        return out

    def test_wait_의_네_갈래(self):
        for name, c in (("wait-done", "wait"), ("wait-interactive", "wait.interactive"),
                        ("wait-compile", "wait.compile-failure"), ("wait-timeout", "wait.timeout")):
            with self.subTest(name):
                self.scenario(name, {"/wait": c}, "wait", self.file)

    def test_show_는_보드를_다_그린_wait_모양이고_한도를_넘긴다(self):
        out = self.scenario("show-file", {"/show": "show.file", "/wait": "wait"}, "show", self.file, "--timeout", "7")
        self.assertEqual(out["outcome"], "BoardDone")
        self.assertIn(("/wait", 7), [(p, b.get("timeout")) for p, b in ContractServer.bodies])
        self.assertNotIn("thumb", out["cards"][0])
        self.assertNotIn("tree", out["cards"][0])
        self.assertIn("changed", out["cards"][0])

    def test_detail_를_주면_show_와_wait_가_썸네일과_트리_경로를_싣는다(self):
        for args in (("show", self.file, "--detail"), ("wait", self.file, "--detail")):
            with self.subTest(args[0]):
                ContractServer.replies = {path: contract(c) for path, c in (("/show", "show.file"), ("/wait", "wait"))}
                out, code = self.run_cli(*args)
                self.assertEqual(code, 0)
                self.assertLessEqual({"image", "thumb", "tree", "changed"}, set(out["cards"][0]))

    def test_show_의_기본_한도는_50초다(self):
        self.scenario("show-file", {"/show": "show.file", "/wait": "wait"}, "show", self.file)
        self.assertIn(("/wait", 50), [(p, b.get("timeout")) for p, b in ContractServer.bodies])

    def test_reload_render_card(self):
        for name, path, c, args in (("reload-done", "/reload", "reload", ("reload", self.file)),
                                    ("reload-compile", "/reload", "reload.compile-failure", ("reload", self.file)),
                                    ("render-done", "/render", "render", ("render",)),
                                    ("card-redrawn", "/card", "card.force", ("card", "1", "--force"))):
            with self.subTest(name):
                self.scenario(name, {path: c}, *args)


class AutoStart(unittest.TestCase):
    def test_show_retries_original_arguments_and_keeps_browser_state(self):
        client = Mock()
        client.needs_start.side_effect = [True, False]
        client.start_for.return_value = respond({"ok": True, "opened": False}), True
        client.post.return_value = respond({"ok": True, "image": "/image.png"})

        result = show(client, parse("show", ["/project/Preview.kt", "--index", "4", "--param", "theme=dark"]))

        path, payload = client.post.call_args.args
        self.assertEqual(path, "/show")
        self.assertEqual((payload["index"], payload["params"]), (4, {"theme": "dark"}))
        self.assertEqual(json.loads(result.text), {"ok": True, "image": "/image.png", "started": True, "opened": False})


class PrepareGolden(Golden, CliCase):
    def test_준비가_안_됐으면_show_가_승인을_묻는다(self):
        out, code = self.run_cli("show", self.file)
        self.check("show-approve", out, code)
        self.assertEqual(out["nextCall"]["tool"], "setup")
        self.assertEqual(out["nextCall"]["arguments"]["project"], os.path.abspath(self.r.root))

    def test_doctor_는_다음과_그다음을_구조로_싣는다(self):
        out, code = self.run_cli("doctor", self.file)
        self.check("doctor-approve", out, code)

    def test_agy_셸의_doctor_는_도구_허용_규칙을_싣는다(self):
        self.agent_env = {"ANTIGRAVITY_AGENT": "1"}
        out, code = self.run_cli("doctor", self.file)
        self.check("doctor-agy-shell", out, code)
        self.assertEqual(out["mcpAllow"]["rule"], "mcp(prevue_prevue/*)")
        self.assertNotIn("tell", out)

    def test_setup_에_덤프_인자가_오면_warmup_호출을_싣는다(self):
        out, code = self.run_cli("setup", self.file, "--module", ":app")
        self.check("setup-refused", out, code)
        self.assertEqual(out["nextCall"], {"tool": "warmup", "arguments": {"file": os.path.abspath(self.file), "module": ":app", "background": True}})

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
        out, code = self.run_cli("doctor", self.file)
        self.check("doctor-preparing", out, code)
        self.assertEqual(out["missing"], ["preparing", "server"])
        out, code = self.run_cli("show", self.file, "--timeout", "1")
        self.check("show-preparing", out, code)
        self.assertEqual(out["outcome"], "Preparing")
        out, code = self.run_cli("warmup", self.file)
        self.check("warmup-preparing", out, code)
        self.assertEqual(out["outcome"], "Preparing")

    def test_백그라운드_warmup_은_Started_로_돌아온다(self):
        record = os.path.join(self.home, ".prevue", "projects", P.repo_key(self.r.root), "preparing.json")
        self.addCleanup(B.stop, [record])
        out, code = self.run_cli("warmup", self.file, "--background")
        self.check("warmup-started", out, code)
        self.assertEqual((out["outcome"], out["nextCall"]["tool"]), ("Started", "show"))

    def test_모듈을_못_정하면_고를_칸을_비운다(self):
        self.r = self.repo(":app", ":wear")
        os.chmod(os.path.join(self.r.root, "gradlew"), 0o755)
        p = subprocess.run([str(CLI), "warmup"], capture_output=True, text=True, cwd=self.r.root,
                           env=dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"), PREVUE_JDK=self.jdk,
                                    ANDROID_HOME=self.sdk, PATH=installed_path()))
        out = json.loads(p.stdout)
        self.check("warmup-choose-module", out, p.returncode)
        self.assertEqual(out["outcome"], "NeedsChoice")
        self.assertEqual(out["nextCall"]["choose"], "module")
        self.assertNotIn("module", out["nextCall"]["arguments"])


if __name__ == "__main__":
    unittest.main()
