import contextlib
from http.server import ThreadingHTTPServer
import io
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

from cli_source import copy_client
from clients.mcp import prevue_mcp as M
from clients.mcp import job as jobs
from clients.mcp.job import Job, Stopped, TimedOut
from clients.sdk.contract import COMMANDS
from launcher.locations import ROOT
from test_plan import P, fake_sdk
from test_seat import SlowServer
from test_server_records import Launch, free_port, prevue_env

PLAIN = {"show": {"target": "{file}"}, "wait": {"files": ["{file}"], "timeout": 1}, "close": {"target": "{file}"}, "previews": {"file": "{file}"},
         "card": {"index": 0}, "reload": {"files": ["{file}"]}, "focus": {"index": 0}, "touch": {"at": "A.kt:1"}, "type": {"text": "글자"},
         "doctor": {"file": "{file}"}, "start": {"classpath": "{file}"}, "warmup": {"file": "{file}"}}


def alive(pid):
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def until(what, seconds=10):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        value = what()
        if value:
            return value
        time.sleep(0.05)
    return None


def tool_call(ident, name, arguments):
    return {"jsonrpc": "2.0", "id": ident, "method": "tools/call", "params": {"name": name, "arguments": arguments}}


def cancelled(ident):
    return {"jsonrpc": "2.0", "method": "notifications/cancelled", "params": {"requestId": ident}}


def replies(out):
    return [json.loads(line) for line in out.getvalue().splitlines()]


class WithoutTheCli(unittest.TestCase):
    def test_every_tool_answers_while_the_cli_entry_only_fails(self):
        with tempfile.TemporaryDirectory() as folder:
            home = os.path.realpath(folder)
            plugin, trace = Path(home, "plugin"), Path(home, "cli-ran")
            copy_client(plugin)
            for entry in (plugin / "bin/prevue", plugin / "cli/clients/cli/main.py"):
                entry.write_text("#!/bin/sh\ntouch '%s'\nexit 99\n" % trace)
            (plugin / "toolchain").mkdir()
            repo = Path(home, "repo")
            repo.mkdir()
            (repo / "gradlew").write_text("#!/bin/sh\nexit 1\n")
            (repo / "gradlew").chmod(0o755)
            file = repo / "A.kt"
            file.touch()
            calls = []
            for at, (name, spec) in enumerate(COMMANDS.items()):
                arguments = json.loads(json.dumps(PLAIN.get(name, {})).replace("{file}", str(file)))
                if M.needs_project(spec) or name == "stop":
                    arguments["project"] = str(repo)
                calls.append(tool_call(at, name, arguments))
            env = prevue_env(home, ANDROID_HOME=fake_sdk(os.path.join(home, "sdk")), PREVUE_PORT_BASE=os.environ["PREVUE_PORT_BASE"])
            server = subprocess.Popen(["sh", str(plugin / "bin/prevue-mcp")], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env=env)
            self.addCleanup(server.kill)
            server.stdin.write("".join(json.dumps(request) + "\n" for request in calls))
            server.stdin.flush()
            found = [json.loads(server.stdout.readline()) for _ in calls]
            server.stdin.close()
            self.assertEqual(server.wait(20), 0)
            server.stdout.close()
            self.assertEqual({reply["id"] for reply in found}, set(range(len(COMMANDS))))
            for reply in found:
                with self.subTest(calls[reply["id"]]["params"]["name"]):
                    self.assertFalse(reply["result"]["isError"], reply)
                    self.assertNotRegex(reply["result"]["content"][0]["text"], r'"(next|then)":')
            self.assertFalse(trace.exists())


class Overlap(unittest.TestCase):
    def repository(self, home, name, port):
        root = Path(home, name)
        root.mkdir()
        (root / "gradlew").touch()
        (root / "gradlew").chmod(0o755)
        Path(home, "servers").mkdir(exist_ok=True)
        Path(home, "servers", f"server-{port}.pid").write_text("1")
        status = {"overlay": f"/h/.prevue/projects/{P.repo_key(str(root))}/server/overlay/app", "root": str(ROOT),
                  "version": P.checkout_version(str(ROOT)), "repo": str(root)}
        return str(root), json.dumps(status)

    def test_two_calls_in_flight_keep_their_own_language_repository_and_output(self):
        with tempfile.TemporaryDirectory() as folder:
            home = os.path.realpath(folder)
            repos = {port: self.repository(home, name, port) for name, port in (("one", "9001"), ("two", "9002"))}
            together, entered = threading.Barrier(2, timeout=10), threading.local()

            def answered(_job, argv, **_options):
                if not getattr(entered, "yes", False):
                    entered.yes = True
                    together.wait()
                port = json.loads(argv[-1])[1]
                time.sleep(0.002)
                return subprocess.CompletedProcess(argv, 0, repos[port][1] + "\n200")

            out, server = io.StringIO(), None
            with mock.patch.object(Job, "run", answered), mock.patch.dict(os.environ, PREVUE_HOME=home, NO_OPEN="1"), \
                    contextlib.redirect_stdout(io.StringIO()) as leaked:
                before = dict(os.environ)
                os.environ.pop("PREVUE_PORT", None)
                before.pop("PREVUE_PORT", None)
                server = M.Server(out)
                for port, lang in (("9001", "ko"), ("9002", "ja")):
                    server.handle(tool_call(port, "open", {"project": repos[port][0], "lang": lang}))
                for worker in server.workers:
                    worker.join()
                self.assertEqual(dict(os.environ), before)
            found = {reply["id"]: json.loads(reply["result"]["content"][0]["text"])["viewer"] for reply in replies(out)}
            self.assertEqual(found, {"9001": "http://127.0.0.1:9001/?lang=ko", "9002": "http://127.0.0.1:9002/?lang=ja"})
            self.assertEqual(leaked.getvalue(), "")


class OtherRepository(unittest.TestCase):
    def test_a_project_without_a_server_never_reaches_the_only_other_server(self):
        received = []

        class Other(SlowServer):
            statuses = 1

            def do_POST(self):
                received.append(self.path)
                self.reply({"ok": True})

        with tempfile.TemporaryDirectory() as folder:
            home = os.path.realpath(folder)
            for name in ("mine", "other"):
                Path(home, name).mkdir()
                Path(home, name, "gradlew").touch()
                Path(home, name, "gradlew").chmod(0o755)
            other = ThreadingHTTPServer(("127.0.0.1", 0), Other)
            Other.status = {"overlay": "/h/.prevue/projects/%s/server/o" % P.repo_key(home + "/other"), "repo": home + "/other", "root": str(ROOT)}
            threading.Thread(target=other.serve_forever, daemon=True).start()
            self.addCleanup(other.server_close)
            self.addCleanup(other.shutdown)
            Path(home, "servers").mkdir()
            Path(home, "servers", "server-%d.pid" % other.server_port).write_text("1")
            with mock.patch.dict(os.environ, PREVUE_HOME=home, NO_OPEN="1"):
                os.environ.pop("PREVUE_PORT", None)
                for project, code in ((home + "/mine", None), (home, 2)):
                    for name, arguments in (("stop", {}), ("board", {}), ("focus", {"index": 0}), ("card", {"index": 0}), ("status", {})):
                        with self.subTest(name, project=project):
                            answer = json.loads(M.call(name, dict(arguments, project=project))["content"][0]["text"])
                            if name != "stop" or code:
                                self.assertEqual(answer["exitCode"], code or 3, answer)
                                self.assertIn("No Gradle repository" if code else "No server", answer["error"])
            self.assertEqual(received, [])


class StuckServer(unittest.TestCase):
    def setUp(self):
        self.dir = os.path.realpath(tempfile.mkdtemp())
        self.file = os.path.join(self.dir, "A.kt")
        listener = socket.socket()
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        from launcher import auth
        directory = Path(self.dir, "servers")
        port = listener.getsockname()[1]
        session = auth.session(directory, port, "test")
        auth.write(session.parent / str(port), session.name)
        self.addCleanup(listener.close)
        env = mock.patch.dict(os.environ, PREVUE_PORT=str(listener.getsockname()[1]), PREVUE_HOME=self.dir)
        env.start()
        self.addCleanup(env.stop)
        self.out = io.StringIO()
        self.server = M.Server(self.out)

    def waiting(self):
        self.server.handle(tool_call(1, "wait", {"files": [self.file]}))
        job = self.server.running[1]
        self.assertTrue(until(lambda: job.child))
        return job.child.pid

    def test_a_cancelled_request_ends_at_once_without_a_reply_and_others_keep_answering(self):
        pid = self.waiting()
        self.server.handle({"jsonrpc": "2.0", "id": 2, "method": "ping"})
        self.server.handle(cancelled(1))
        self.assertTrue(until(lambda: not alive(pid), 3))
        self.server.close()
        self.assertEqual([reply["id"] for reply in replies(self.out)], [2])

    def test_the_end_of_input_stops_a_request_in_flight(self):
        pid = self.waiting()
        started = time.monotonic()
        self.server.close()
        self.assertLess(time.monotonic() - started, 5)
        self.assertFalse(alive(pid))

    def test_a_request_over_the_limit_is_stopped_and_says_so(self):
        with mock.patch.object(M, "seconds", return_value=1):
            result = M.call("wait", {"files": [self.file]})
        self.assertTrue(result["isError"])
        self.assertIn("did not finish in 1 seconds and was stopped", result["content"][0]["text"])


class Jobs(unittest.TestCase):
    def sleeper(self, body="time.sleep(30)"):
        return [sys.executable, "-c", "import signal, sys, time\n" + body]

    def test_a_stopped_job_starts_nothing_more(self):
        job = Job()
        job.stop()
        with self.assertRaises(Stopped), mock.patch.object(jobs.subprocess, "Popen") as started:
            job.run(["true"])
        started.assert_not_called()

    def test_a_child_is_asked_to_end_before_it_is_killed(self):
        with tempfile.TemporaryDirectory() as folder:
            ready, asked = Path(folder, "ready"), Path(folder, "asked")
            body = ("signal.signal(signal.SIGTERM, lambda *a: open(%r, 'w').close())\nopen(%r, 'w').close()\nwhile True: time.sleep(1)"
                    % (str(asked), str(ready)))
            job, ended = Job(), []

            def run():
                try:
                    job.run(self.sleeper(body), stdout=subprocess.PIPE)
                except Stopped:
                    ended.append(True)

            with mock.patch.object(jobs, "GRACE_SECONDS", 0.5):
                thread = threading.Thread(target=run)
                thread.start()
                self.assertTrue(until(ready.exists))
                job.stop()
                self.assertTrue(until(asked.exists))
                thread.join(10)
            self.assertEqual(ended, [True])

    def test_the_limit_counts_over_every_child_of_the_call(self):
        job = Job()
        job.limit(0.6)
        with self.assertRaises(TimedOut):
            for _ in range(10):
                job.run(self.sleeper("time.sleep(0.2)"))


class PreparationCancel(unittest.TestCase):
    setUp = Launch.setUp
    put_down = Launch.put_down
    launched = Launch.launched
    SLEEP = Launch.SLEEP

    def workers(self):
        listed = subprocess.run(["ps", "-axww", "-o", "pid=,command="], capture_output=True, text=True).stdout
        mine = os.path.join(self.home, "plugin", "cli", "launcher", "worker.py")
        return [int(line.split()[0]) for line in listed.splitlines() if mine in line]

    def test_cancelling_a_start_stops_the_worker_and_the_worker_it_started(self):
        port = str(free_port())
        server = subprocess.Popen(["sh", os.path.join(self.home, "plugin/bin/prevue-mcp")], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  text=True, env=dict(self.env, PREVUE_PORT=port, NO_OPEN="1"), cwd=self.home)
        self.addCleanup(server.stdout.close)
        self.addCleanup(server.wait)
        self.addCleanup(server.kill)

        def send(request):
            server.stdin.write(json.dumps(request) + "\n")
            server.stdin.flush()

        send(tool_call(1, "start", {"classpath": os.path.join(self.home, "dump.json")}))
        self.launched(port)
        self.assertEqual(len(self.workers()), 2)
        send(cancelled(1))
        self.assertTrue(until(lambda: not self.workers(), 8), self.workers())
        send({"jsonrpc": "2.0", "id": 2, "method": "ping"})
        self.assertEqual(json.loads(server.stdout.readline())["id"], 2)
        server.stdin.close()


if __name__ == "__main__":
    unittest.main()
