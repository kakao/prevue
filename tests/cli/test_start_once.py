import json
import os
from pathlib import Path
import subprocess
import sys
import unittest

from cli_source import SRC
from launcher import prevue_plan as P
from test_background import Prepared
from test_show_by_name import SCREEN

SERVER = """\
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
import sys
import threading

sys.path[:0] = __PATHS__
from auth_server import SignedHandler, register

option = lambda name: sys.argv[sys.argv.index(name) + 1]


class Server(SignedHandler, BaseHTTPRequestHandler):
    def do_GET(self):
        self.answer({"ok": True, "overlay": "/h/.prevue/projects/%s/server/o" % __KEY__, "module": ":core:ui", "modules": [":core:ui"],
                     "root": option("--root"), "repo": __REPO__})

    def do_POST(self):
        asked = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        with open(__LOG__, "a") as log:
            log.write(json.dumps([self.path, asked]) + "\\n")
        self.answer({"ok": True, "outcome": "BoardDone", "exitCode": 0, "tab": "opened", "cards": []})
        if self.path == "/shutdown":
            threading.Timer(0.2, os._exit, (0,)).start()

    def answer(self, body):
        payload = json.dumps(body).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, *_):
        pass


server = HTTPServer(("127.0.0.1", int(option("--port"))), Server)
register(server, os.path.join(os.environ["PREVUE_HOME"], "servers"))
server.serve_forever()
"""


class StartOnce(Prepared):
    def setUp(self):
        super().setUp()
        self.file = self.repo.src(":core:ui", "Cards.kt")
        Path(self.file).write_text(SCREEN.format(package="a", name="CardPreview"), encoding="utf-8")
        self.requests = Path(self.tmp.name, "requests.jsonl")
        for jar in ("prevue.jar", "prevue-bridge.jar"):
            Path(self.plugin, "server", jar).touch()
        with open(os.path.join(self.plugin, "server", "prevue-env"), "a") as settings:
            settings.write('PREVUE_VIEWER="$DIST/viewer"\n')
        values = {"__PATHS__": [str(SRC), str(Path(__file__).resolve().parent)], "__KEY__": P.repo_key(self.repo.root), "__REPO__": self.repo.root,
                  "__LOG__": str(self.requests)}
        script = SERVER
        for name, value in values.items():
            script = script.replace(name, repr(value))
        Path(self.jdk, "bin/java").write_text(f"#!{sys.executable}\n" + script, encoding="utf-8")
        self.begin(sleep="0")
        self.finished()

    def tearDown(self):
        self.stop()
        super().tearDown()

    def stop(self):
        return self.prevue("stop", {"project": self.repo.root})

    def tool(self, arguments):
        request = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "show", "arguments": arguments}}
        with subprocess.Popen(["sh", os.path.join(self.plugin, "bin/prevue-mcp")], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True,
                              env=self.env(), cwd=self.tmp.name) as server:
            server.stdin.write(json.dumps(request) + "\n")
            server.stdin.flush()
            answer = json.loads(server.stdout.readline())
        return json.loads(answer["result"]["content"][0]["text"])

    def shows(self):
        rows = [json.loads(line) for line in self.requests.read_text().splitlines()]
        return [{key: asked[key] for key in ("target", "index", "params") if key in asked} for path, asked in rows if path == "/show"]

    def test_a_new_server_is_asked_once_for_exactly_what_was_asked(self):
        by_file, by_name = {"target": self.file}, {"target": "CardPreview", "project": self.repo.root}
        card = {"index": 2, "params": {"theme": "dark"}}
        dev = lambda arguments: self.prevue("show", arguments)[1]
        for call, given in ((self.tool, {**by_file, **card}), (self.tool, {**by_name, **card}), (dev, {**by_file, "index": 2}), (dev, {**by_name, **card})):
            with self.subTest(given, call=call):
                self.requests.write_text("")
                answer = call(given)
                self.assertEqual((answer.get("outcome"), answer.get("started")), ("BoardDone", True), answer)
                self.assertEqual(self.shows(), [{key: value for key, value in given.items() if key != "project"}])
                self.assertEqual(self.stop()[0], 0)


if __name__ == "__main__":
    unittest.main()
