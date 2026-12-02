"""cli/prevue_mcp.py — MCP 도구가 인자를 검증한 뒤 prevue CLI 를 인자 목록으로 실행하는가. 실행: python3 -m unittest discover -s tests/cli"""

import io
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "plugin", "cli"))
import prevue_mcp as M  # noqa: E402


class Ran:
    def __init__(self, stdout="", stderr="", returncode=0):
        self.stdout, self.stderr, self.returncode = stdout, stderr, returncode


class Recorder:
    def __init__(self, outcome):
        self.outcome, self.calls = outcome, []

    def __call__(self, argv, where):
        self.calls.append((argv, where))
        if isinstance(self.outcome, Exception):
            raise self.outcome
        return self.outcome


class CommandTest(unittest.TestCase):
    def setUp(self):
        self.project = tempfile.mkdtemp()
        self.file = os.path.join(self.project, "Screen.kt")

    def test_show_file_runs_in_its_directory(self):
        argv, where = M.command("show", {"target": self.file, "index": 1, "params": {"name": "a b"}, "lang": "ko"})
        self.assertEqual(argv, ["show", self.file, "--index", "1", "--param", "name=a b", "--lang", "ko"])
        self.assertEqual(where, self.project)

    def test_show_fqn_needs_project(self):
        with self.assertRaises(M.Refused):
            M.command("show", {"target": "demo.ScreenKt.Greeting"})
        argv, where = M.command("show", {"target": "demo.ScreenKt.Greeting", "project": self.project})
        self.assertEqual((argv, where), (["show", "demo.ScreenKt.Greeting"], self.project))

    def test_wait_without_files_needs_project(self):
        with self.assertRaises(M.Refused):
            M.command("wait", {})
        self.assertEqual(M.command("wait", {"project": self.project, "timeout": 110}), (["wait", "--timeout", "110"], self.project))
        self.assertEqual(M.command("wait", {"files": [self.file]}), (["wait", self.file], self.project))

    def test_status_runs_in_project(self):
        self.assertEqual(M.command("status", {"project": self.project}), (["status"], self.project))

    def test_refuses_what_the_cli_must_not_receive(self):
        refused = [
            ("warmup", {"project": self.project}),
            ("status", {}),
            ("status", {"project": "relative/path"}),
            ("status", {"project": os.path.join(self.project, "missing")}),
            ("status", {"project": self.project, "port": 8791}),
            ("show", {"target": "Screen.kt"}),
            ("show", {"target": "--help"}),
            ("show", {"target": self.file, "index": -1}),
            ("show", {"target": self.file, "index": True}),
            ("show", {"target": self.file, "params": {"--port": "1"}}),
            ("show", {"target": self.file, "params": {"name": 1}}),
            ("show", {"target": self.file, "lang": "--port"}),
            ("wait", {"files": ["Screen.kt"]}),
            ("wait", {"files": self.file}),
            ("wait", {"files": [self.file], "timeout": 111}),
            ("wait", {"files": [self.file], "timeout": "30"}),
        ]
        for name, arguments in refused:
            with self.subTest(name=name, arguments=arguments):
                with self.assertRaises(M.Refused):
                    M.command(name, arguments)


class CallTest(unittest.TestCase):
    def setUp(self):
        self.project = tempfile.mkdtemp()

    def test_returns_cli_output_without_a_shell(self):
        run = Recorder(Ran(stdout='{"ok":true}\n'))
        result = M.call("status", {"project": self.project}, run=run)
        self.assertEqual(result, {"content": [{"type": "text", "text": '{"ok":true}'}], "isError": False})
        self.assertEqual(run.calls, [([M.PREVUE, "status"], self.project)])

    def test_failure_carries_the_exit_code(self):
        result = M.call("status", {"project": self.project}, run=Recorder(Ran(stdout='{"ok":false}', returncode=3)))
        self.assertTrue(result["isError"])
        self.assertEqual([item["text"] for item in result["content"]], ['{"ok":false}', "exit 3"])

    def test_refusal_does_not_run_the_cli(self):
        run = Recorder(Ran())
        result = M.call("warmup", {"project": self.project}, run=run)
        self.assertEqual(run.calls, [])
        self.assertTrue(result["isError"])
        self.assertFalse(json.loads(result["content"][0]["text"])["ok"])

    def test_long_output_is_cut(self):
        result = M.call("status", {"project": self.project}, run=Recorder(Ran(stdout="x" * (M.OUTPUT_LIMIT + 5))))
        text = result["content"][0]["text"]
        self.assertTrue(text.startswith("x" * M.OUTPUT_LIMIT + "\n[truncated: 5 more characters"))

    def test_timeout_is_reported(self):
        run = Recorder(subprocess.TimeoutExpired("prevue", M.RUN_SECONDS))
        result = M.call("status", {"project": self.project}, run=run)
        self.assertTrue(result["isError"])
        self.assertIn("did not finish", result["content"][0]["text"])
        self.assertIn("Check `prevue status`", result["content"][0]["text"])

    def test_show_timeout_says_to_start_the_server(self):
        file = os.path.join(self.project, "Screen.kt")
        result = M.call("show", {"target": file}, run=Recorder(subprocess.TimeoutExpired("prevue", M.RUN_SECONDS)))
        self.assertIn("Run `prevue start`", result["content"][0]["text"])


class ExecuteTest(unittest.TestCase):
    def test_runs_an_argument_list_in_the_directory(self):
        where = os.path.realpath(tempfile.mkdtemp())
        done = M.execute([sys.executable, "-c", "import os,sys; print(os.getcwd()); print(sys.argv[1])", "a b; echo x"], where)
        self.assertEqual((done.returncode, done.stdout.splitlines()), (0, [where, "a b; echo x"]))

    def test_timeout_stops_children_that_hold_the_output(self):
        marker = os.path.join(tempfile.mkdtemp(), "alive")
        grandchild = "import time,sys; time.sleep(3); open(sys.argv[1],'w').close()"
        parent = ("import subprocess,sys,time; subprocess.Popen([sys.executable,'-c',%r,sys.argv[1]]); time.sleep(30)" % grandchild)
        started = time.time()
        with self.assertRaises(subprocess.TimeoutExpired):
            M.execute([sys.executable, "-c", parent, marker], tempfile.gettempdir(), seconds=0.5)
        self.assertLess(time.time() - started, 2.5)
        time.sleep(3.2)
        self.assertFalse(os.path.exists(marker))

    def test_timeout_returns_even_when_a_detached_process_holds_the_output(self):
        detached = "import time; time.sleep(4)"
        parent = ("import subprocess,sys,time; subprocess.Popen([sys.executable,'-c',%r], start_new_session=True); time.sleep(30)" % detached)
        started = time.time()
        with self.assertRaises(subprocess.TimeoutExpired):
            M.execute([sys.executable, "-c", parent], tempfile.gettempdir(), seconds=0.5, drain=0.5)
        self.assertLess(time.time() - started, 3)


class ServeTest(unittest.TestCase):
    def exchange(self, *requests):
        out = io.StringIO()
        M.serve([json.dumps(request) for request in requests], out)
        return [json.loads(line) for line in out.getvalue().splitlines()]

    def test_handshake_lists_three_tools(self):
        replies = self.exchange(
            {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}},
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
        )
        self.assertEqual([reply["id"] for reply in replies], [1, 2])
        self.assertEqual(replies[0]["result"]["protocolVersion"], "2025-06-18")
        self.assertEqual([tool["name"] for tool in replies[1]["result"]["tools"]], ["show", "wait", "status"])

    def test_unknown_method_is_an_error_and_noise_is_skipped(self):
        out = io.StringIO()
        M.serve(["not json", "", json.dumps({"jsonrpc": "2.0", "id": 7, "method": "resources/list"})], out)
        reply = json.loads(out.getvalue())
        self.assertEqual((reply["id"], reply["error"]["code"]), (7, -32601))

    def test_a_broken_request_is_answered_and_the_server_keeps_reading(self):
        replies = self.exchange(
            {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": None},
            {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": ["show"]},
            {"jsonrpc": "2.0", "id": 3, "method": "tools/list"},
        )
        self.assertEqual([reply.get("error", {}).get("code") for reply in replies], [-32602, -32602, None])
        self.assertEqual(len(replies[2]["result"]["tools"]), 3)

    def test_an_unexpected_failure_is_an_internal_error(self):
        original = M.call
        M.call = lambda name, arguments: 1 / 0
        try:
            replies = self.exchange(
                {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "status"}},
                {"jsonrpc": "2.0", "id": 2, "method": "ping"},
            )
        finally:
            M.call = original
        self.assertEqual(replies[0]["error"]["code"], -32603)
        self.assertEqual(replies[1]["result"], {})

    def test_real_process_speaks_only_protocol_on_stdout(self):
        requests = [
            {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
            {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "warmup", "arguments": {}}},
        ]
        done = subprocess.run([sys.executable, M.__file__], input="\n".join(json.dumps(r) for r in requests) + "\n",
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True, timeout=30)
        replies = [json.loads(line) for line in done.stdout.splitlines()]
        self.assertEqual([reply["id"] for reply in replies], [1, 2])
        self.assertTrue(replies[1]["result"]["isError"])


if __name__ == "__main__":
    unittest.main()
