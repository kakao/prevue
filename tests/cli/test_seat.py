"""데몬 자리 고르기 — 바쁜 데몬의 status 가 늦어도 같은 저장소의 데몬에게 말하는가. 실행: python3 -m unittest discover -s tests/cli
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

from test_plan import PORT_BASE, PORT_SPAN, Case, P

ROOT = Path(__file__).resolve().parents[2] / "plugin"


class SlowDaemon(BaseHTTPRequestHandler):
    """첫 status 는 CLI 의 2초 상한을 넘겨 답한다 — 렌더 줄 뒤에 선 데몬. 그다음부터는 바로 답한다."""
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
        data = json.dumps(body, separators=(",", ":")).encode()   # 실제 데몬처럼 빈칸 없이 — CLI 가 sed 로 읽는다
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


class DaemonSeat(Case):
    """임시 저장소 하나와, 그 저장소 자리(port_of)에 handler 로 답하는 가짜 데몬. ours 면 기록도 산 것으로 둔다."""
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
        self.handler.status = {"overlay": f"{self.home}/.prevue/projects/{key}/daemon/{self.port}/overlay/app",
                               "root": str(ROOT) if self.ours else "/elsewhere", "version": P.checkout_version(str(ROOT)), "module": ":app", "modules": [":app"], "variant": "debug"}
        try:
            self.server = ThreadingHTTPServer(("127.0.0.1", self.port), self.handler)
        except OSError:
            self.skipTest(f"{self.port} 를 다른 프로세스가 쓰고 있다")
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        daemons = os.path.join(self.home, ".prevue", "daemons")
        os.makedirs(daemons)
        if not self.ours:
            return
        # 기록은 명령줄이 그 포트의 데몬일 때만 산 것으로 읽힌다(cli/daemon_records.py ours)
        stand_in = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)", "prevue.daemon.MainKt", "--port", str(self.port)])
        self.addCleanup(stand_in.wait)
        self.addCleanup(stand_in.kill)
        Path(daemons, f"daemon-{self.port}.pid").write_text(str(stand_in.pid))



class Seat(DaemonSeat):
    handler = SlowDaemon

    def setUp(self):
        SlowDaemon.statuses, SlowDaemon.waited = 0, []
        super().setUp()

    def test_첫_status_가_늦어도_같은_저장소의_데몬에게_말한다(self):
        env = dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        p = subprocess.run([str(ROOT / "bin/prevue"), "wait", self.file], capture_output=True, text=True, cwd=self.tmp.name, env=env)
        self.assertEqual(SlowDaemon.waited, ["/wait"], p.stdout + p.stderr)
        self.assertGreaterEqual(SlowDaemon.statuses, 2, "첫 물음이 시간을 넘겨야 이 경우다")


class BusyNeighbor(SlowDaemon):
    """다른 워크트리의 데몬이 렌더 · 기동 중이라 status 가 늘 CLI 의 2초 상한을 넘긴다."""

    def do_GET(self):
        time.sleep(2.5)
        self.reply(type(self).status)


class NeighborSeat(DaemonSeat):
    handler = BusyNeighbor
    ours = False

    def setUp(self):
        BusyNeighbor.waited = []
        super().setUp()

    def test_자리에_앉은_바쁜_남의_데몬에게_말하지_않는다(self):
        env = dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        p = subprocess.run([str(ROOT / "bin/prevue"), "show", self.file], capture_output=True, text=True, cwd=self.tmp.name, env=env)
        self.assertEqual(BusyNeighbor.waited, [], p.stdout + p.stderr)


class PortBase(Case):
    def test_대역_시작이_수가_아니면_사용법이다(self):
        for value in ("87x1", "08791"):
            with self.subTest(value=value):
                p = subprocess.run([str(ROOT / "bin/prevue"), "status"], capture_output=True, text=True, cwd=self.tmp.name,
                                   env=dict(os.environ, PREVUE_PORT_BASE=value, PREVUE_HOME=self.tmp.name))
                self.assertEqual(p.returncode, 2, p.stdout + p.stderr)
                self.assertIn("PREVUE_PORT_BASE", json.loads(p.stdout)["error"])


class FocusDaemon(SlowDaemon):
    def do_GET(self):
        self.reply(type(self).status)

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        type(self).waited.append((self.path, body))
        self.reply({"ok": True})


class FocusOptions(DaemonSeat):
    handler = FocusDaemon

    def test_절대_방향은_시스템_UI와_구별되고_가로_인자와_인셋_필드는_보내지_않는다(self):
        FocusDaemon.waited = []
        env = dict(os.environ, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        cases = [
            (["--device", "duo", "--folded", "--orientation", "landscape-right"],
             {"device": "duo", "folded": True, "orientation": "landscape-right", "systemUi": None}),
            (["--size", "fold8-folded-land"], {"size": "fold8-folded-land", "device": None}),
            (["--system-ui", "off"], {"systemUi": "off"}),
            (["--edge-to-edge", "on"], {"edgeToEdge": "on"}),
            (["--edge-to-edge", "auto"], {"edgeToEdge": "auto"}),
        ]
        for args, expected in cases:
            with self.subTest(args=args):
                result = subprocess.run([str(ROOT / "bin/prevue"), "focus", "0", *args], cwd=self.r.root, env=env, capture_output=True, text=True)
                self.assertEqual(0, result.returncode, result.stdout + result.stderr)
                path, body = FocusDaemon.waited[-1]
                self.assertEqual("/focus", path)
                self.assertTrue(body["interactive"])
                for key, value in expected.items():
                    self.assertEqual(value, body[key], body)
                self.assertNotIn("deviceInsets", body)
                self.assertNotIn("landscape", body)

    def test_기기_인셋_켬끔_옵션은_없어_사용법_오류다(self):
        FocusDaemon.waited = []
        env = dict(os.environ, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        for value in ("on", "off"):
            with self.subTest(value=value):
                result = subprocess.run([str(ROOT / "bin/prevue"), "focus", "0", "--device", "s26", "--device-insets", value],
                                        cwd=self.r.root, env=env, capture_output=True, text=True)
                self.assertEqual(2, result.returncode, result.stdout + result.stderr)
                self.assertNotIn("--device-insets", result.stderr)
        self.assertEqual([], FocusDaemon.waited)

    def test_상대_가로_옵션은_없어_사용법_오류다(self):
        FocusDaemon.waited = []
        env = dict(os.environ, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        result = subprocess.run([str(ROOT / "bin/prevue"), "focus", "0", "--device", "tablet", "--landscape"],
                                cwd=self.r.root, env=env, capture_output=True, text=True)
        self.assertEqual(2, result.returncode, result.stdout + result.stderr)
        self.assertEqual([], FocusDaemon.waited)
