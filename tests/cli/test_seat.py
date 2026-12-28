"""서버 자리 고르기 — 바쁜 서버의 status 가 늦어도 같은 저장소의 서버에게 말하는가. 실행: python3 -m unittest discover -s tests/cli
"""

import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
import time
from unittest.mock import patch

from cli_source import CLI
from auth_server import SignedHandler, register
from test_plan import PORT_BASE, PORT_SPAN, Case, P
from launcher.seats import absolute, working_directory

ROOT = Path(__file__).resolve().parents[2] / "plugin"


class LogicalCwd(Case):
    def test_relative_file_preserves_symlink_path_for_the_repository_key(self):
        root = Path(self.tmp.name)
        physical = root / "physical"
        physical.mkdir()
        logical = root / "logical"
        logical.symlink_to(physical, target_is_directory=True)
        with patch("launcher.seats.os.getcwd", return_value=str(physical)), patch.dict(os.environ, PWD=str(logical)):
            self.assertEqual(absolute("Preview.kt"), str(logical / "Preview.kt"))
            self.assertEqual(working_directory(), str(logical))
        with patch("launcher.seats.os.getcwd", return_value=str(physical)), patch.dict(os.environ, PWD=str(root)):
            self.assertEqual(working_directory(), str(physical))


class SlowServer(SignedHandler, BaseHTTPRequestHandler):
    """첫 status 는 CLI 의 2초 상한을 넘겨 답한다 — 렌더 줄 뒤에 선 서버. 그다음부터는 바로 답한다."""
    status = {}
    statuses = 0
    waited = []
    lock = threading.Lock()

    def do_GET(self):
        if self.path != "/status":
            self.send_error(404)
            return
        with type(self).lock:
            type(self).statuses += 1
            first = type(self).statuses == 1
        if first:
            time.sleep(2.5)
        self.reply(type(self).status)

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length", 0)))
        type(self).waited.append(self.path)
        self.reply({"ok": True, "complete": True, "cards": []})

    def reply(self, body):
        data = json.dumps(body, separators=(",", ":")).encode()
        try:
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, *args):
        pass


class ServerSeat(Case):
    """임시 저장소 하나와, 그 저장소 자리(port_of)에 handler 로 답하는 가짜 서버. ours 면 기록도 산 것으로 둔다."""
    handler = None
    ours = True

    def setUp(self):
        super().setUp()
        self.r = self.repo(":app")
        os.chmod(os.path.join(self.r.root, "gradlew"), 0o755)
        self.file = self.r.src(":app")
        self.r.built(":app", "debug")
        self.home = os.path.join(self.tmp.name, "home")
        own = P.repo_key(os.path.abspath(self.r.root))
        key = own if self.ours else "elsewhere"
        self.port = PORT_BASE + int(hashlib.sha256(own.encode()).hexdigest()[:8], 16) % PORT_SPAN   # bin/prevue port_of
        self.handler.status = {"overlay": f"{self.home}/.prevue/projects/{key}/server/{self.port}/overlay/app",
                               "root": str(ROOT) if self.ours else "/elsewhere", "version": P.checkout_version(str(ROOT)), "module": ":app", "modules": [":app"], "variant": "debug"}
        try:
            self.server = ThreadingHTTPServer(("127.0.0.1", self.port), self.handler)
        except OSError:
            self.skipTest(f"{self.port} 를 다른 프로세스가 쓰고 있다")
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        servers = os.path.join(self.home, ".prevue", "servers")
        os.makedirs(servers)
        register(self.server, servers)
        if not self.ours:
            return
        stand_in = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)", "prevue.server.MainKt", "--port", str(self.port)])
        self.addCleanup(stand_in.wait)
        self.addCleanup(stand_in.kill)
        Path(servers, f"server-{self.port}.pid").write_text(str(stand_in.pid))



class Seat(ServerSeat):
    handler = SlowServer

    def setUp(self):
        SlowServer.statuses, SlowServer.waited = 0, []
        super().setUp()

    def test_첫_status_가_늦어도_같은_저장소의_서버에게_말한다(self):
        env = dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        p = subprocess.run([str(CLI), "wait", self.file], capture_output=True, text=True, cwd=self.tmp.name, env=env)
        self.assertEqual(SlowServer.waited, ["/wait"], p.stdout + p.stderr)
        self.assertGreaterEqual(SlowServer.statuses, 2, "첫 물음이 시간을 넘겨야 이 경우다")


class BusyNeighbor(SlowServer):
    """다른 워크트리의 서버가 렌더 · 기동 중이라 status 가 늘 CLI 의 2초 상한을 넘긴다."""

    def do_GET(self):
        time.sleep(2.5)
        self.reply(type(self).status)


class NeighborSeat(ServerSeat):
    handler = BusyNeighbor
    ours = False

    def setUp(self):
        BusyNeighbor.waited = []
        super().setUp()

    def test_자리에_앉은_바쁜_남의_서버에게_말하지_않는다(self):
        env = dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        p = subprocess.run([str(CLI), "show", self.file], capture_output=True, text=True, cwd=self.tmp.name, env=env)
        self.assertEqual(BusyNeighbor.waited, [], p.stdout + p.stderr)


class PortBase(Case):
    def test_대역_시작이_수가_아니면_사용법이다(self):
        for value in ("87x1", "08791"):
            with self.subTest(value=value):
                p = subprocess.run([str(CLI), "status"], capture_output=True, text=True, cwd=self.tmp.name,
                                   env=dict(os.environ, PREVUE_PORT_BASE=value, PREVUE_HOME=self.tmp.name))
                self.assertEqual(p.returncode, 2, p.stdout + p.stderr)
                self.assertIn("PREVUE_PORT_BASE", json.loads(p.stdout)["error"])


class FocusServer(SlowServer):
    def do_GET(self):
        self.reply(type(self).status)

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        type(self).waited.append((self.path, body))
        self.reply({"ok": True})


class FocusOptions(ServerSeat):
    handler = FocusServer

    def test_절대_방향은_시스템_UI와_구별되고_가로_인자와_인셋_필드는_보내지_않는다(self):
        FocusServer.waited = []
        env = dict(os.environ, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        cases = [
            (["--device", "duo", "--folded", "--orientation", "landscape-right"],
             {"device": "duo", "folded": True, "orientation": "landscape-right"}),
            (["--size", "fold8-folded-land"], {"size": "fold8-folded-land"}),
            (["--system-ui", "off"], {"systemUi": "off"}),
            (["--edge-to-edge", "on"], {"edgeToEdge": "on"}),
            (["--edge-to-edge", "auto"], {"edgeToEdge": "auto"}),
        ]
        for args, expected in cases:
            with self.subTest(args=args):
                result = subprocess.run([str(CLI), "focus", "0", *args], cwd=self.r.root, env=env, capture_output=True, text=True)
                self.assertEqual(0, result.returncode, result.stdout + result.stderr)
                path, body = FocusServer.waited[-1]
                self.assertEqual("/focus", path)
                self.assertNotIn("off", body)
                for key, value in expected.items():
                    self.assertEqual(value, body[key], body)
                self.assertNotIn("deviceInsets", body)
                self.assertNotIn("landscape", body)

    def test_기기_인셋_켬끔_옵션은_없어_사용법_오류다(self):
        FocusServer.waited = []
        env = dict(os.environ, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        for value in ("on", "off"):
            with self.subTest(value=value):
                result = subprocess.run([str(CLI), "focus", "0", "--device", "s26", "--device-insets", value],
                                        cwd=self.r.root, env=env, capture_output=True, text=True)
                self.assertEqual(2, result.returncode, result.stdout + result.stderr)
                self.assertNotIn("--device-insets", result.stderr)
        self.assertEqual([], FocusServer.waited)

    def test_상대_가로_옵션은_없어_사용법_오류다(self):
        FocusServer.waited = []
        env = dict(os.environ, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        result = subprocess.run([str(CLI), "focus", "0", "--device", "tablet", "--landscape"],
                                cwd=self.r.root, env=env, capture_output=True, text=True)
        self.assertEqual(2, result.returncode, result.stdout + result.stderr)
        self.assertEqual([], FocusServer.waited)
