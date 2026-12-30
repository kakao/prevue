from http.server import BaseHTTPRequestHandler
import json
import os
from pathlib import Path
import subprocess
import unittest

from cli_source import sdk_argv
from auth_server import SignedHandler
from test_seat import ROOT, ServerSeat


def recorded(name):
    return json.loads((ROOT.parent / "src/server/app/src/test/contract" / (name + ".json")).read_text(encoding="utf-8"))["example"]


class SlowIndex(SignedHandler, BaseHTTPRequestHandler):
    status = {}
    asked = []
    answer = {}

    def do_GET(self):
        self.reply(type(self).status)

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        type(self).asked.append(body)
        self.reply(type(self).answer)

    def reply(self, body):
        data = json.dumps(body, separators=(",", ":")).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


class Waiting(ServerSeat):
    handler = SlowIndex

    def setUp(self):
        SlowIndex.asked = []
        super().setUp()

    def previews(self, **arguments):
        env = dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        return subprocess.run(sdk_argv("previews", arguments), capture_output=True, text=True, cwd=self.tmp.name, env=env)

    def test_서버의_판정과_종료_코드를_한_번_물어_그대로_낸다(self):
        for name, code in (("previews.of", 0), ("previews.of.none", 1), ("previews.of.pending", 3)):
            with self.subTest(name):
                SlowIndex.asked, SlowIndex.answer = [], recorded(name)
                p = self.previews(of="lib.Badge", file=self.file)
                self.assertEqual((p.returncode, json.loads(p.stdout)), (code, recorded(name)), p.stderr)
                self.assertEqual(SlowIndex.asked, [{"of": "lib.Badge", "file": self.file, "by": "agent"}])

    def test_파일_없이_불러도_지금_저장소에_서버가_없으면_남의_서버에게_묻지_않는다(self):
        other = Path(self.tmp.name, "other")
        other.mkdir()
        Path(other, "settings.gradle.kts").touch()
        gradlew = Path(other, "gradlew")
        gradlew.touch()
        gradlew.chmod(0o755)
        env = dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        p = subprocess.run(sdk_argv("previews", {"of": "Badge"}), capture_output=True, text=True, cwd=other, env=env)
        self.assertEqual(p.returncode, 3, p.stdout + p.stderr)
        self.assertEqual(SlowIndex.asked, [])


class NoServer(ServerSeat):
    """자리에 아무도 없다 — 기록만 지우면 된다."""
    handler = SlowIndex

    def test_서버가_없으면_파일을_찾아_show_하라고_3_으로_답한다(self):
        self.server.shutdown()
        self.server.server_close()
        for f in Path(self.home, ".prevue", "servers").glob("server-*.pid"):
            f.unlink()
        env = dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        p = subprocess.run(sdk_argv("previews", {"of": "Badge", "file": self.file}), capture_output=True, text=True,
                           cwd=self.tmp.name, env=env)
        self.assertEqual(p.returncode, 3, p.stdout + p.stderr)
        self.assertIn("call show with the absolute file path as target", json.loads(p.stdout)["error"])


if __name__ == "__main__":
    unittest.main()
