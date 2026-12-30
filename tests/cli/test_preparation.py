import json
import secrets
import io
import os
from pathlib import Path
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock
from urllib.parse import parse_qs, urlsplit
from urllib.error import HTTPError
from urllib.request import urlopen, Request as HttpRequest

from cli_source import copy_client
from launcher import auth, prevue_prepare as preparation

REPO = Path(__file__).resolve().parents[2]


class Request(unittest.TestCase):
    def test_fileless_request_does_not_open_a_module_name_as_a_file(self):
        self.assertEqual(preparation.target_file("warmup", {"module": ":ui", "project": "/repo", "show": True}), "")

    def test_handoff_keeps_request_identity_and_checks_the_checkout(self):
        state = {"phase": "environment", "server": "http://127.0.0.1:12345/", "id": "a" * 32, "file": "/a b/File.kt", "started": 100,
                 "status": "http://127.0.0.1:54321/preparation/" + "a" * 32}
        with mock.patch.object(preparation, "read_server", return_value=io.StringIO(json.dumps({"root": str(preparation.ROOT)}))):
            query = parse_qs(urlsplit(preparation.handoff(state)).query)
        self.assertEqual(query["file"], [state["file"]])
        self.assertEqual(query["id"], [state["id"]])
        self.assertEqual(query["preparationStatus"], [state["status"]])
        with mock.patch.object(preparation, "read_server", return_value=io.StringIO(json.dumps({"root": "/other-checkout"}))):
            self.assertIsNone(preparation.handoff(state))

    def test_failure_after_the_server_came_up_still_hands_off_to_the_viewer(self):
        state = {"phase": "failure", "server": "http://127.0.0.1:12345/", "id": "a" * 32, "file": "/a/File.kt", "started": 100,
                 "error": "File.kt has no @Preview function"}
        with mock.patch.object(preparation, "read_server", return_value=io.StringIO(json.dumps({"root": str(preparation.ROOT)}))):
            self.assertTrue(preparation.handoff(state).startswith(state["server"] + "?"))
        self.assertIsNone(preparation.handoff(dict(state, server="")))


class PreparationProcess(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="prevue-prepare-")
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name) / "checkout with spaces"
        copy_client(self.root)
        (self.root / "viewer/js").mkdir(parents=True)
        (self.root / "viewer/prepare.html").write_text("<h1>준비</h1>")
        (self.root / "viewer/strings").mkdir()
        for dictionary in ("en.json", "ko.json"):
            shutil.copyfile(REPO / "src/clients/viewer/assets/strings" / dictionary, self.root / "viewer/strings" / dictionary)
        self.script = self.root / "runtime/launcher/prevue_prepare.py"
        self.runner = self.root / "runtime/run.py"
        self.runner.write_text("""
import json, sys
from launcher import prevue_prepare
from launcher.call import Call
result, code = prevue_prepare.run("warmup", sys.argv[1], json.loads(sys.argv[2]), Call("/"))
print(json.dumps(result))
sys.exit(code)
""")
        self.home = Path(self.tmp.name) / "prevue"
        self.env = dict(os.environ, PREVUE_HOME=str(self.home), NO_OPEN="1")
        self.log = Path(self.tmp.name) / "calls.jsonl"
        self.env["PREPARATION_TEST_LOG"] = str(self.log)
        worker = self.root / "runtime/launcher/worker.py"
        worker.write_text("#!" + sys.executable + "\n" + '''
import json, os, pathlib, sys, time
request = json.loads(sys.argv[1])
with open(os.environ['PREPARATION_TEST_LOG'], 'a') as out:
    out.write(json.dumps([request['command'], request['arguments']]) + '\\n')
if request['command'] == 'warmup':
    time.sleep(float(os.environ.get('PREPARATION_TEST_DELAY', '.15')))
    if os.environ.get('PREPARATION_TEST_FAIL'):
        print(json.dumps({'ok':False, 'error':'Gradle compile failed'}));sys.exit(1)
    print(json.dumps({'ok':True, 'classpath':'/dump with space.json', 'resourcesClasspath':'/app dump.json', 'module':':ui', 'variant':'debug'}))
else:
    sys.path.insert(0, str(pathlib.Path(__file__).parents[1]))
    from launcher.prevue_prepare import update_state
    update_state(request['call']['preparation'], phase='environment', server='http://127.0.0.1:1/')
    result={'viewer':'http://127.0.0.1:1/', 'opened':False}
    if not os.environ.get('PREPARATION_TEST_STATUS_ONLY'): result['ok']=True
    judged = json.loads(os.environ.get('PREPARATION_TEST_JUDGED', '{}'))
    print(json.dumps(dict(result, **judged)))
    sys.exit(judged.get('exitCode', 0))
''')
        worker.chmod(0o755)
        self.addCleanup(self.stop_servers)
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            self.port = str(probe.getsockname()[1])

    def stop_servers(self):
        for file in self.home.glob("preparations/*/server.json"):
            try:
                os.kill(json.loads(file.read_text())["pid"], signal.SIGTERM)
            except ProcessLookupError:
                pass

    def launch(self, given, **env):
        process = subprocess.Popen([sys.executable, str(self.runner), self.port, json.dumps(dict(given, show=True))],
                                   env=dict(self.env, **env), stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.addCleanup(lambda: process.poll() is None and process.kill())
        return process

    def wait_state(self):
        end = time.monotonic() + 5
        while time.monotonic() < end:
            files = list(self.home.glob("preparations/*/server.json"))
            if files:
                self.directory = files[0].parent
                state = preparation.read_state(self.directory)
                port = json.loads(files[0].read_text())["port"]
                return state, "http://127.0.0.1:%s/preparation/%s" % (port, state["id"])
            time.sleep(.02)
        self.fail("preparation server did not start")

    def test_warmup_is_visible_before_completion_then_opens_the_chosen_file(self):
        file = str(self.root / "Preview File.kt")
        process = self.launch({"file": file, "noOpen": True}, PREPARATION_TEST_DELAY=".6")
        _, url = self.wait_state()
        with self.poll(url) as response:
            self.assertEqual(json.load(response)["phase"], "project")
        output, error = process.communicate(timeout=5)
        self.assertEqual(process.returncode, 0, error)
        result = json.loads(output)
        self.assertTrue(result["ok"])
        self.assertFalse(result["opened"])
        calls = [json.loads(line) for line in self.log.read_text().splitlines()]
        self.assertEqual(calls[0], ["warmup", {"file": file}])
        self.assertEqual(calls[1], ["start", {"classpath": "/dump with space.json", "resourcesFrom": "/app dump.json",
                                              "show": str(Path(file).resolve()), "noOpen": True}])
        with self.poll(url) as response:
            self.assertEqual(json.load(response)["phase"], "environment")

    def test_failure_keeps_the_reason_and_does_not_start_a_preview(self):
        process = self.launch({"module": ":ui"}, PREPARATION_TEST_FAIL="1")
        _, url = self.wait_state()
        process.communicate(timeout=5)
        self.assertEqual(process.returncode, 1)
        with self.poll(url) as response:
            state = json.load(response)
        self.assertEqual((state["phase"], state["error"]), ("failure", "Gradle compile failed"))
        self.assertEqual(len(self.log.read_text().splitlines()), 1)

    def judged(self, **answer):
        process = self.launch({"module": ":ui"}, PREPARATION_TEST_JUDGED=json.dumps(answer))
        _, url = self.wait_state()
        output, error = process.communicate(timeout=5)
        self.assertEqual(process.returncode, answer["exitCode"], error)
        with self.poll(url) as response:
            return json.loads(output), json.load(response)["phase"]

    def test_board_drawn_with_a_save_missing_is_not_a_failed_preparation(self):
        result, phase = self.judged(ok=False, outcome="BoardDone", exitCode=1, rendered=True, fresh=None, stale={"resources": {}})
        self.assertEqual((result["ok"], result["outcome"], result["rendered"], result["fresh"], phase), (False, "Done", True, None, "environment"))

    def test_board_that_could_not_be_drawn_is_a_failed_preparation(self):
        result, phase = self.judged(ok=False, outcome="BoardDone", exitCode=1, rendered=False, fresh=None)
        self.assertEqual((result["ok"], phase), (False, "failure"))

    def test_interrupt_does_not_start_a_preview_and_is_visible_in_the_browser(self):
        process = self.launch({"module": ":ui"}, PREPARATION_TEST_DELAY="30")
        _, url = self.wait_state()
        end = time.monotonic() + 3
        while not self.log.exists() and time.monotonic() < end:
            time.sleep(.02)
        process.send_signal(signal.SIGTERM)
        process.communicate(timeout=5)
        self.assertEqual(process.returncode, 130)
        with self.poll(url) as response:
            state = json.load(response)
        self.assertEqual(state["phase"], "failure")
        self.assertIn("interrupted", state["error"])
        self.assertEqual(state["errorKey"], "prep.stopped")
        self.assertEqual(len(self.log.read_text().splitlines()), 1)

    def slow_server(self, seconds):
        text = self.script.read_text()
        self.assertIn("    server = ThreadingHTTPServer(", text)
        slow = "    sys.stderr.write('slow boot\\n'); sys.stderr.flush(); time.sleep(%s)\n    server = ThreadingHTTPServer(" % seconds
        self.script.write_text(text.replace("    server = ThreadingHTTPServer(", slow, 1))

    def test_server_that_never_answers_ends_with_guidance_and_keeps_its_stderr(self):
        self.slow_server(30)
        process = self.launch({"module": ":ui"}, PREVUE_PREPARATION_WAIT=".5")
        output, error = process.communicate(timeout=10)
        self.assertEqual(process.returncode, 1, error)
        result = json.loads(output)
        self.assertFalse(result["ok"])
        self.assertNotIn("Errno", result["error"])
        self.assertIn("Ask your agent", result["error"])
        self.assertEqual(Path(result["log"]).name, "preparation-server-%s.log" % self.port)
        self.assertIn("slow boot", Path(result["log"]).read_text())
        self.assertFalse(self.log.exists())
        self.assertEqual(list(self.home.glob("preparations/*")), [])

    def test_interrupt_while_waiting_for_the_server_ends_at_once(self):
        self.slow_server(30)
        process = self.launch({"module": ":ui"}, PREVUE_PREPARATION_WAIT="20")
        time.sleep(1)
        process.send_signal(signal.SIGTERM)
        output, error = process.communicate(timeout=5)
        self.assertEqual(process.returncode, 130, error)
        self.assertIn("interrupted", json.loads(output)["error"])
        self.assertNotIn("log", json.loads(output))

    def test_server_that_answers_late_is_waited_for(self):
        self.slow_server(2.5)
        process = self.launch({"module": ":ui"}, PREVUE_PREPARATION_WAIT="5")
        output, error = process.communicate(timeout=10)
        self.assertEqual(process.returncode, 0, error)
        self.assertTrue(json.loads(output)["ok"])

    def test_private_state_and_parent_paths_are_not_static_files(self):
        process = self.launch({"module": ":ui"})
        state, url = self.wait_state()
        base = url.split("/preparation/")[0]
        for path in ("/state.json", "/js/preparation/../../runtime/launcher/prevue_prepare.py", "/preparation/wrong-request"):
            with self.assertRaises(HTTPError) as error:
                urlopen(base + path, timeout=2)
            self.assertEqual(error.exception.code, 404)
            error.exception.close()
        process.communicate(timeout=5)

    def poll(self, url):
        port = urlsplit(url).port
        key = (self.directory / "viewer").read_text()
        endpoint = f"http://127.0.0.1:{port}/viewer/request"
        headers = {"Content-Type": "application/json", "Origin": "null"}
        nonce = secrets.token_hex(32)
        with urlopen(HttpRequest(endpoint, b"{}", {**headers, "X-Prevue-Challenge": nonce}), timeout=2) as response:
            challenge, proof = response.read().decode().split(":")
        self.assertEqual(auth.sign(key, f"hello\n{port}\n{nonce}\n{challenge}"), proof)
        signature = auth.sign(key, f"request\n{port}\n{challenge}\nPOST\n/viewer/request\n", b"{}")
        headers["X-Prevue-Proof"] = challenge + ":" + signature
        request = HttpRequest(endpoint, b"{}", headers)
        with urlopen(request, timeout=2) as response:
            data = response.read()
            self.assertEqual(auth.sign(key, f"response\n{challenge}\n200\n", data), response.headers["X-Prevue-Reply"])
        with self.assertRaises(HTTPError) as replay:
            urlopen(request, timeout=2)
        self.assertEqual(replay.exception.code, 401)
        return io.BytesIO(data)

    def test_preparation_is_a_private_self_contained_page(self):
        process = self.launch({"module": ":ui"})
        _, url = self.wait_state()
        base = url.split("/preparation/")[0]
        with self.assertRaises(HTTPError) as denied:
            urlopen(base + "/", timeout=2)
        self.assertEqual(denied.exception.code, 401)
        guidance = denied.exception.read().decode()
        self.assertIn("다시 열어", guidance)
        self.assertIn("Ask your agent to reopen", guidance)
        self.assertNotRegex(guidance, "prevue open|[a-f0-9]{64}")
        for path in (url, base + "/js/messages.js", base + "/js/react.js", base + "/fonts/PretendardVariable.woff2"):
            with self.assertRaises(HTTPError) as error:
                urlopen(path, timeout=2)
            self.assertEqual(error.exception.code, 404)
        page = (REPO / "build/plugin/viewer/local-prepare.html").read_text()
        self.assertIn("data:font/woff2;base64,", page)
        self.assertNotIn('type="module" src=', page)
        process.communicate(timeout=5)

    def test_fileless_start_accepts_the_existing_status_response_and_limits_cors(self):
        process = self.launch({"module": ":ui"}, PREPARATION_TEST_STATUS_ONLY="1")
        _, url = self.wait_state()
        output, error = process.communicate(timeout=5)
        self.assertEqual(process.returncode, 0, error)
        self.assertNotIn("ok", json.loads(output))
        self.assertEqual(preparation.read_state(self.directory)["phase"], "environment")
        endpoint = url.split("/preparation/")[0] + "/viewer/request"
        for origin in ("http://127.0.0.1:1", "http://127.0.0.1:2", "null"):
            with self.assertRaises(HTTPError) as error:
                urlopen(HttpRequest(endpoint, b"{}", {"Origin": origin, "Content-Type": "application/json"}), timeout=2)
            self.assertEqual(error.exception.code, 401 if origin == "null" else 403)
            self.assertIsNone(error.exception.headers.get("Access-Control-Allow-Origin"))


class Reattach(unittest.TestCase):
    """다시 띄울 때 보던 탭이 있으면 새 탭(준비 화면)을 열지 않는다(D-112)."""

    def setUp(self):
        self.home = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.home)
        patch = mock.patch.dict(os.environ, {"PREVUE_HOME": self.home})
        patch.start(); self.addCleanup(patch.stop)
        self.marker = Path(self.home) / "servers" / "reattach-8828"
        self.marker.parent.mkdir()

    def test_start_takes_the_fresh_mark_once(self):
        self.marker.write_text(str(time.time()))
        self.assertTrue(preparation.reattaching("start", "8828"))
        self.assertFalse(self.marker.exists())
        self.assertFalse(preparation.reattaching("start", "8828"))

    def test_old_or_missing_mark_opens_as_before(self):
        self.assertFalse(preparation.reattaching("start", "8828"))
        self.marker.write_text(str(time.time() - 121))
        self.assertFalse(preparation.reattaching("start", "8828"))

    def test_warmup_asks_the_running_server_for_viewers(self):
        for viewers, expected in ((2, True), (0, False)):
            with mock.patch.object(preparation, "read_server", return_value=io.StringIO(json.dumps({"viewers": viewers}))):
                self.assertEqual(preparation.reattaching("warmup", "8828"), expected)
        self.assertFalse(preparation.reattaching("warmup", "1"))

    def test_reattach_is_confirmed_by_the_new_server_viewers(self):
        with mock.patch.object(preparation, "read_server", return_value=io.StringIO(json.dumps({"viewers": 1}))):
            self.assertTrue(preparation.reattached("http://127.0.0.1:8828/"))
        with mock.patch.object(preparation, "read_server", side_effect=lambda *a, **k: io.StringIO(json.dumps({"viewers": 0}))):
            self.assertFalse(preparation.reattached("http://127.0.0.1:8828/", wait=.5))
        self.assertFalse(preparation.reattached(None))


if __name__ == "__main__":
    unittest.main()
