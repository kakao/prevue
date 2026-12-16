"""cli/prevue_mcp.py — CLI 명령마다 도구 하나, 인자는 nextCall 그대로, 판정은 응답 안에. 실행: python3 -m unittest discover -s tests/cli"""

import base64
import glob
import io
import json
import os
import shlex
import stat
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

from cli_source import CLI, REPO
from clients.mcp import prevue_mcp as M  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
PLUGIN = os.path.join(HERE, "..", "..", "plugin")

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 16
READ_ONLY = {"help", "status", "log", "paths", "board", "previews", "selection", "doctor", "wait"}
OPEN_WORLD = {"setup", "warmup"}
COMMANDS = {"show", "wait", "close", "previews", "board", "card", "reload", "render", "selection", "focus", "touch", "scroll",
            "type", "open", "doctor", "start", "setup", "warmup", "status", "log", "paths", "stop"}


class Ran:
    def __init__(self, stdout="", stderr="", returncode=0):
        self.stdout, self.stderr, self.returncode = stdout, stderr, returncode


class Recorder:
    def __init__(self, outcome):
        self.outcome, self.calls = outcome, []

    def __call__(self, argv, where, seconds, track=None):
        self.calls.append((argv, where, seconds))
        if isinstance(self.outcome, Exception):
            raise self.outcome
        return self.outcome


def picture(folder, name):
    path = os.path.join(folder, name)
    with open(path, "wb") as stream:
        stream.write(PNG)
    return path


class ToolListTest(unittest.TestCase):
    def test_every_command_plus_help(self):
        names = [tool["name"] for tool in M.TOOLS]
        self.assertEqual(len(names), 23)
        self.assertEqual(set(names), COMMANDS | {"help"})

    def test_annotations_are_all_written_out(self):
        for tool in M.TOOLS:
            with self.subTest(tool=tool["name"]):
                self.assertEqual(tool["annotations"]["readOnlyHint"], tool["name"] in READ_ONLY)
                self.assertIs(tool["annotations"]["destructiveHint"], False)
                self.assertEqual(tool["annotations"]["openWorldHint"], tool["name"] in OPEN_WORLD)

    def test_help_topics_are_the_help_files(self):
        help_tool = next(tool for tool in M.TOOLS if tool["name"] == "help")
        topics = help_tool["inputSchema"]["properties"]["topic"]["enum"]
        self.assertIn("failures", topics)
        self.assertTrue(COMMANDS <= set(topics))


class NextCallTest(unittest.TestCase):
    def setUp(self):
        self.tmp = os.path.realpath(tempfile.mkdtemp())

    def slots(self):
        for path in sorted(glob.glob(os.path.join(HERE, "golden", "*.json"))):
            with open(path, encoding="utf-8") as stream:
                text = stream.read().replace("<tmp>/<case>", self.tmp)
            out = json.loads(text)["stdout"]
            for key in ("next", "then"):
                if isinstance(out.get(key + "Call"), dict):
                    yield os.path.basename(path), out[key], out[key + "Call"]

    def test_golden_next_calls_run_as_the_same_command_line(self):
        os.makedirs(os.path.join(self.tmp, "repo"), exist_ok=True)
        seen = 0
        for name, line, slot in self.slots():
            with self.subTest(golden=name, line=line):
                arguments = dict(slot["arguments"])
                if slot.get("choose"):
                    arguments[slot["choose"]] = slot["options"][0]
                    line = line.replace("<%s>" % "|".join(slot["options"]), shlex.quote(slot["options"][0]))
                argv, where = M.command(slot["tool"], arguments)
                if "timeout" not in arguments and "--timeout" in argv:
                    del argv[argv.index("--timeout"):argv.index("--timeout") + 2]
                self.assertEqual(argv, shlex.split(line)[1:])
                self.assertTrue(where.startswith(self.tmp) or not M.COMMANDS[slot["tool"]]["takesProject"])
                seen += 1
        self.assertGreaterEqual(seen, 4)

    def test_show_and_wait_wait_fifty_seconds_unless_told(self):
        file = os.path.join(self.tmp, "Screen.kt")
        self.assertEqual(M.command("wait", {"files": [file]})[0], ["wait", file, "--timeout", "50"])
        self.assertEqual(M.command("show", {"target": file, "timeout": 7, "params": {"n": "a b"}, "lang": "ko"})[0],
                         ["show", file, "--param", "n=a b", "--timeout", "7", "--lang", "ko"])

    def test_tools_without_a_file_run_in_project(self):
        self.assertEqual(M.command("touch", {"at": "Screen.kt:12#2", "action": "long", "project": self.tmp}),
                         (["touch", "long", "--at", "Screen.kt:12#2"], self.tmp))
        self.assertEqual(M.command("scroll", {"amount": -0.5, "horizontal": True, "project": self.tmp})[0],
                         ["scroll", "-0.5", "--horizontal"])
        self.assertEqual(M.command("focus", {"index": 2, "off": True, "project": self.tmp})[0], ["focus", "2", "--off"])
        self.assertEqual(M.command("stop", {"mine": True}), (["stop", "--mine"], os.path.expanduser("~")))
        self.assertEqual(M.command("start", {"classpath": "/dumps/cp.json", "watch": ["/a", "/b"]}),
                         (["start", "--classpath", "/dumps/cp.json", "--watch", "/a", "--watch", "/b"], "/dumps"))
        self.assertEqual(M.command("paths", {}), (["paths"], os.path.expanduser("~")))
        self.assertEqual(M.command("warmup", {"module": ":app", "out": "/elsewhere/cp.json", "project": self.tmp})[1], self.tmp)

    def test_every_command_takes_lang_like_the_next_calls_carry(self):
        file = os.path.join(self.tmp, "A.kt")
        for tool in M.TOOLS:
            self.assertEqual("lang" in tool["inputSchema"]["properties"], tool["name"] != "help", tool["name"])
        self.assertEqual(M.command("doctor", {"file": file, "lang": "ko"})[0], ["doctor", file, "--lang", "ko"])
        self.assertEqual(M.command("setup", {"lang": "ko"})[0], ["setup", "--background", "--lang", "ko"])

    def test_setup_and_warmup_always_run_in_the_background(self):
        file = os.path.join(self.tmp, "A.kt")
        self.assertEqual(M.command("warmup", {"file": file, "background": False})[0], ["warmup", file, "--background"])
        self.assertEqual(M.command("setup", {"offline": True})[0], ["setup", "--offline", "--background"])

    def test_focus_false_switches_mean_the_other_way(self):
        self.assertEqual(M.command("focus", {"index": 0, "on": False, "project": self.tmp})[0], ["focus", "0", "--off"])
        self.assertEqual(M.command("focus", {"index": 0, "off": False, "project": self.tmp})[0], ["focus", "0", "--on"])

    def test_typed_text_may_look_like_a_flag_but_not_like_a_global_one(self):
        self.assertEqual(M.command("type", {"text": "--timeout", "project": self.tmp})[0], ["type", "--timeout"])
        for text in ("-h", "--help", "--port", "--lang", "--project"):
            with self.assertRaises(M.Refusal):
                M.command("type", {"text": text, "project": self.tmp})

    def test_refuses_what_the_cli_must_not_receive(self):
        file = os.path.join(self.tmp, "Screen.kt")
        refused = [
            ("status", {}),
            ("status", {"project": "relative/path"}),
            ("status", {"project": os.path.join(self.tmp, "missing")}),
            ("status", {"project": self.tmp, "port": 8791}),
            ("board", {}),
            ("show", {"target": "Screen.kt"}),
            ("show", {"target": "--help"}),
            ("show", {"target": file, "index": -1}),
            ("show", {"target": file, "index": True}),
            ("show", {"target": file, "params": {"--port": "1"}}),
            ("show", {"target": file, "lang": "--port"}),
            ("wait", {"files": ["Screen.kt"]}),
            ("wait", {"files": [file], "timeout": 111}),
            ("warmup", {"file": file, "module": "--project"}),
            ("touch", {"at": "A.kt:1", "x": 1, "y": 2, "project": self.tmp}),
            ("touch", {"x": 1, "project": self.tmp}),
            ("focus", {"index": 0, "on": True, "off": True, "project": self.tmp}),
            ("scroll", {"amount": 11, "project": self.tmp}),
            ("start", {"classpath": file, "fg": True}),
            ("previews", {"project": self.tmp}),
            ("setup", {"project": self.tmp}),
            ("start", {"classpath": file, "project": self.tmp}),
        ]
        for name, arguments in refused:
            with self.subTest(name=name, arguments=arguments):
                with self.assertRaises(M.Refusal):
                    M.command(name, arguments)


class ErrorRuleTest(unittest.TestCase):
    def setUp(self):
        self.project = tempfile.mkdtemp()

    def test_is_error_only_when_the_tool_could_not_run(self):
        rows = [
            ("exit 0", Ran('{"ok":true,"exitCode":0}'), False),
            ("exit 1 compile", Ran('{"ok":false,"outcome":"CompileFailed","exitCode":1}', returncode=1), False),
            ("exit 2 usage", Ran('{"ok":false,"exitCode":2,"error":"usage"}', returncode=2), False),
            ("exit 3 no server", Ran('{"ok":false,"outcome":"NoServer","exitCode":3}', returncode=3), False),
            ("not json", Ran("plain log line", returncode=1), False),
            ("cannot run", OSError("no such file"), True),
            ("over the limit", subprocess.TimeoutExpired("prevue", 1), True),
        ]
        for label, outcome, failed in rows:
            with self.subTest(label):
                self.assertIs(M.call("status", {"project": self.project}, run=Recorder(outcome))["isError"], failed)

    def test_bad_arguments_are_an_error_and_do_not_run(self):
        run = Recorder(Ran())
        result = M.call("warmup", {"project": "relative"}, run=run)
        self.assertEqual(run.calls, [])
        self.assertTrue(result["isError"])

    def test_plain_output_carries_its_exit_code(self):
        result = M.call("log", {"project": self.project}, run=Recorder(Ran("tail", returncode=1)))
        self.assertEqual([item["text"] for item in result["content"]], ["tail", "exit 1"])

    def test_limits(self):
        run = Recorder(Ran("{}"))
        file = os.path.join(self.project, "A.kt")
        for name, arguments, seconds in (("setup", {}, 120), ("warmup", {"file": file}, 120), ("wait", {"files": [file]}, 70),
                                         ("show", {"target": file}, 120), ("show", {"target": file, "timeout": 110}, 130),
                                         ("start", {"classpath": file}, 300), ("board", {"project": self.project}, 120)):
            M.call(name, arguments, run=run)
            self.assertEqual(run.calls[-1][2], seconds, name)

    def test_a_failure_carries_the_end_of_stderr(self):
        result = M.call("setup", {}, run=Recorder(Ran('{"ok":false,"exitCode":1}', "gradle\nFAILURE: boom", returncode=1)))
        self.assertFalse(result["isError"])
        self.assertEqual(result["content"][1]["text"], "stderr (end):\ngradle\nFAILURE: boom")
        quiet = M.call("setup", {}, run=Recorder(Ran('{"ok":true}', "progress", returncode=0)))
        self.assertEqual(len(quiet["content"]), 1)

    def test_long_output_is_cut(self):
        result = M.call("status", {"project": self.project}, run=Recorder(Ran("x" * (M.OUTPUT_LIMIT + 5))))
        self.assertTrue(result["content"][0]["text"].startswith("x" * M.OUTPUT_LIMIT + "\n[truncated: 5 more characters"))

    def test_the_cli_knows_the_mcp_server_called_it(self):
        directory = tempfile.mkdtemp()
        done = M.execute([fake_cli(directory, "print(os.environ.get('PREVUE_MCP', ''))")], directory)
        self.assertEqual(done.stdout.strip(), "1")

    def test_the_cli_always_answers_the_mcp_server_in_detail(self):
        directory = tempfile.mkdtemp()
        done = M.execute([fake_cli(directory, "print(os.environ.get('PREVUE_DETAIL', ''))")], directory)
        self.assertEqual(done.stdout.strip(), "1")

    def test_help_reads_the_help_file(self):
        result = M.call("help", {"topic": "failures"})
        self.assertFalse(result["isError"])
        self.assertIn("COMPILE", result["content"][0]["text"])
        self.assertTrue(M.call("help", {"topic": "../VERSION"})["isError"])


class PictureTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.file = os.path.join(self.dir, "A.kt")

    def images(self, name, arguments, response):
        result = M.call(name, arguments, run=Recorder(Ran(json.dumps(response))))
        return [item for item in result["content"][1:] if item["type"] != "text" or not item["text"].startswith("Inline image")]

    def note(self, name, arguments, response):
        result = M.call(name, arguments, run=Recorder(Ran(json.dumps(response))))
        return [item["text"] for item in result["content"][1:] if item["type"] == "text"]

    def cards(self, count, changed):
        return [{"index": i, "ok": True, "image": picture(self.dir, f"{i}.png"), "thumb": picture(self.dir, f"{i}.thumb.png"),
                 **({"changed": changed(i)} if changed else {})} for i in range(count)]

    def test_wait_carries_one_redrawn_card_and_names_the_others(self):
        response = {"outcome": "BoardDone", "cards": self.cards(4, lambda i: i != 0)}
        images = self.images("wait", {"files": [self.file]}, response)
        self.assertEqual(len(images), 1)
        self.assertTrue(images[0]["type"] == "image" and base64.b64decode(images[0]["data"]) == PNG)
        self.assertEqual(self.note("wait", {"files": [self.file]}, response),
                         ["Inline image: card 1. Not inline: card 2, 3 — call card with that index to see one."])

    def test_the_note_comes_before_the_images(self):
        response = {"outcome": "BoardDone", "cards": self.cards(3, lambda i: True)}
        result = M.call("wait", {"files": [self.file]}, run=Recorder(Ran(json.dumps(response))))
        self.assertEqual([item["type"] for item in result["content"]], ["text", "text", "image"])

    def test_nothing_left_out_carries_no_note(self):
        self.assertEqual(self.note("wait", {"files": [self.file]}, {"outcome": "BoardDone", "cards": self.cards(3, lambda i: i == 2)}), [])
        self.assertEqual(self.note("show", {"target": self.file}, {"cards": self.cards(2, None)}), [])
        self.assertEqual(self.note("wait", {"files": [self.file]}, {"outcome": "CompileFailed", "cards": self.cards(3, lambda i: True)}), [])

    def test_cached_cards_without_changed_are_not_redrawn(self):
        self.assertEqual(self.images("wait", {"files": [self.file]}, {"cards": self.cards(2, None)}), [])

    def test_start_with_a_board_carries_images_like_show(self):
        cp = os.path.join(self.dir, "cp.json")
        self.assertEqual(len(self.images("start", {"classpath": cp}, {"cards": self.cards(2, None)})), 2)

    def test_show_carries_the_first_two_and_names_the_others(self):
        response = {"cards": self.cards(5, None)}
        self.assertEqual(len(self.images("show", {"target": self.file}, response)), 2)
        self.assertEqual(self.note("show", {"target": self.file}, response),
                         ["Inline image: card 0, 1. Not inline: card 2, 3, 4 — call card with that index to see one."])

    def test_compile_failure_carries_no_images(self):
        response = {"outcome": "CompileFailed", "cards": self.cards(2, lambda i: True)}
        self.assertEqual(self.images("wait", {"files": [self.file]}, response), [])

    def test_operations_carry_one_settled_image_thumb_first(self):
        thumb = picture(self.dir, "t.png")
        response = {"ok": True, "settled": True, "image": os.path.join(self.dir, "missing.png"), "thumb": thumb}
        images = self.images("touch", {"x": 1, "y": 2, "project": self.dir}, response)
        self.assertEqual([item["type"] for item in images], ["image"])

    def sized(self, name, width, height):
        path = os.path.join(self.dir, name)
        with open(path, "wb") as stream:
            stream.write(b"\x89PNG\r\n\x1a\n" + b"\0\0\0\rIHDR" + width.to_bytes(4, "big") + height.to_bytes(4, "big"))
        return path

    def test_a_scaled_live_image_says_its_scale_before_the_image(self):
        response = {"ok": True, "image": self.sized("full.png", 720, 1600), "thumb": self.sized("small.png", 480, 1067),
                    "width": 720, "height": 1600}
        result = M.call("touch", {"x": 1, "y": 2, "project": self.dir}, run=Recorder(Ran(json.dumps(response))))
        self.assertEqual([item["type"] for item in result["content"]], ["text", "text", "image"])
        self.assertEqual(result["content"][1]["text"], "Inline image: 480×1067, scaled from the 720×1600 PNG. "
                                                       "To touch a point read from it, pass its x · y with thumb.")
        self.assertIn("scaled from the 720×1600", self.note("focus", {"index": 0, "on": True, "project": self.dir}, response)[0])

    def test_an_unscaled_image_or_a_board_card_says_nothing_of_scale(self):
        narrow = self.sized("narrow.png", 400, 800)
        self.assertEqual(self.note("touch", {"x": 1, "y": 2, "project": self.dir},
                                   {"image": narrow, "thumb": narrow, "width": 400, "height": 800}), [])
        wide = {"image": self.sized("full.png", 720, 1600), "thumb": self.sized("small.png", 480, 1067), "width": 720, "height": 1600}
        self.assertEqual(self.note("card", {"index": 0, "project": self.dir}, wide), [])

    def test_thumb_goes_to_the_cli_only_with_x_and_y(self):
        self.assertEqual(M.command("touch", {"x": 10, "y": 20, "thumb": True, "project": self.dir}),
                         (["touch", "10", "20", "--thumb"], self.dir))
        self.assertTrue(M.call("touch", {"at": "A.kt:1", "thumb": True, "project": self.dir})["isError"])

    def test_without_thumb_the_image_is_used_and_unreadable_stays_a_path(self):
        image = picture(self.dir, "full.png")
        self.assertEqual(self.images("render", {"project": self.dir}, {"image": image})[0]["type"], "image")
        missing = os.path.join(self.dir, "gone.png")
        result = M.call("render", {"project": self.dir}, run=Recorder(Ran(json.dumps({"image": missing}))))
        self.assertFalse(result["isError"])
        self.assertEqual(result["content"][1], {"type": "text", "text": "image not readable: " + missing})

    def test_board_text_drops_thumb_and_tree_but_the_images_still_come(self):
        cards = [dict(c, tree=c["image"] + ".viewinfo.json") for c in self.cards(2, lambda i: True)]
        result = M.call("wait", {"files": [self.file]}, run=Recorder(Ran("log line\n" + json.dumps({"cards": cards}))))
        lead, _, last = result["content"][0]["text"].rpartition("\n")
        self.assertEqual(lead, "log line")
        self.assertEqual([set(c) for c in json.loads(last)["cards"]], [{"index", "ok", "image", "changed"}] * 2)
        self.assertEqual([item["type"] for item in result["content"][1:]], ["text", "image"])

    def test_detail_keeps_thumb_and_tree_and_does_not_reach_the_cli(self):
        cards = [dict(c, tree=c["image"] + ".viewinfo.json") for c in self.cards(1, None)]
        run = Recorder(Ran(json.dumps({"cards": cards})))
        result = M.call("show", {"target": self.file, "detail": True}, run=run)
        self.assertEqual(json.loads(result["content"][0]["text"])["cards"], cards)
        self.assertNotIn("--detail", run.calls[-1][0])

    def test_other_tools_keep_paths(self):
        self.assertEqual(self.images("board", {"project": self.dir}, {"cards": self.cards(2, lambda i: True)}), [])


def fake_cli(folder, body):
    path = os.path.join(folder, "prevue")
    with open(path, "w") as stream:
        stream.write("#!%s\nimport os, sys, time\n%s\n" % (sys.executable, body))
    os.chmod(path, os.stat(path).st_mode | stat.S_IXUSR)
    return path


def alive(pid):
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    return True


class CancelTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.pidfile = os.path.join(self.dir, "pid")
        self.original = M.PREVUE
        M.PREVUE = fake_cli(self.dir, "open(%r, 'w').write(str(os.getpid()))\ntime.sleep(30)\nprint('{}')" % self.pidfile)

    def tearDown(self):
        M.PREVUE = self.original

    def started(self):
        deadline = time.time() + 10
        while time.time() < deadline:
            if os.path.exists(self.pidfile) and self.pid():
                return self.pid()
            time.sleep(0.05)
        self.fail("fake prevue did not start")

    def pid(self):
        with open(self.pidfile) as stream:
            text = stream.read()
        return int(text) if text else None

    def call(self, ident):
        return {"jsonrpc": "2.0", "id": ident, "method": "tools/call", "params": {"name": "board", "arguments": {"project": self.dir}}}

    def test_cancel_stops_the_process_and_others_keep_answering(self):
        out = io.StringIO()
        server = M.Server(out)
        server.handle(self.call(1))
        pid = self.started()
        server.handle({"jsonrpc": "2.0", "id": 2, "method": "ping"})
        server.handle({"jsonrpc": "2.0", "method": "notifications/cancelled", "params": {"requestId": 1}})
        server.close()
        replies = [json.loads(line) for line in out.getvalue().splitlines()]
        self.assertEqual([reply["id"] for reply in replies], [2])
        time.sleep(0.2)
        self.assertFalse(alive(pid))

    def test_cancel_asks_politely_first(self):
        marker = os.path.join(self.dir, "term")
        M.PREVUE = fake_cli(self.dir, "import signal\nsignal.signal(signal.SIGTERM, lambda *a: (open(%r, 'w').close(), sys.exit(0)))\n"
                                      "open(%r, 'w').write(str(os.getpid()))\ntime.sleep(30)" % (marker, self.pidfile))
        server = M.Server(io.StringIO())
        server.handle(self.call(1))
        self.started()
        server.handle({"jsonrpc": "2.0", "method": "notifications/cancelled", "params": {"requestId": 1}})
        server.close()
        self.assertTrue(os.path.exists(marker))

    def test_end_of_input_stops_running_calls(self):
        def lines():
            yield json.dumps(self.call(1))
            self.started()
        started = time.time()
        M.serve(lines(), io.StringIO())
        self.assertLess(time.time() - started, 10)
        time.sleep(0.2)
        self.assertFalse(alive(self.pid()))


class ServeTest(unittest.TestCase):
    def exchange(self, *requests):
        out = io.StringIO()
        M.serve([json.dumps(request) for request in requests], out)
        return sorted((json.loads(line) for line in out.getvalue().splitlines()), key=lambda reply: reply["id"])

    def test_handshake_lists_the_tools(self):
        replies = self.exchange(
            {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}},
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
        )
        self.assertEqual(replies[0]["result"]["protocolVersion"], "2025-06-18")
        self.assertEqual(replies[0]["result"]["serverInfo"]["name"], "prevue")
        self.assertEqual(len(replies[1]["result"]["tools"]), 23)

    def initialize(self, client):
        params = {"protocolVersion": "2025-06-18", **({"clientInfo": client} if client is not None else {})}
        return self.exchange({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": params})[0]["result"]

    def test_codex_is_told_where_the_skill_is_and_how_to_name_the_tools(self):
        with tempfile.TemporaryDirectory() as directory:
            skill_root = os.path.join(directory, "skills")
            subprocess.run(["sh", str(REPO / "tools/gen-agents.sh"), "--product", skill_root], check=True)
            expected = os.path.join(skill_root, "codex", "prevue", "SKILL.md")
            with mock.patch.object(M, "CODEX_SKILL", expected):
                guide = self.initialize({"name": "codex-mcp-client", "title": "Codex", "version": "0.172.0"})["instructions"]
            skill = guide.split(" is at ", 1)[1].split(". ", 1)[0]
            self.assertTrue(os.path.isfile(skill), skill)
            self.assertEqual(skill, expected)
        self.assertIn("tools.mcp__prevue__<command>", guide)

    def test_other_clients_get_no_instructions(self):
        for client in ({"name": "claude-code", "version": "2.1.337"}, {"name": "antigravity"}, {}, "codex-mcp-client", None):
            self.assertNotIn("instructions", self.initialize(client), client)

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

    def test_an_id_that_is_not_plain_is_refused_and_reading_goes_on(self):
        out = io.StringIO()
        M.serve([json.dumps({"jsonrpc": "2.0", "id": [1], "method": "tools/call", "params": {"name": "help"}}),
                 json.dumps({"jsonrpc": "2.0", "method": "notifications/cancelled", "params": {"requestId": {"a": 1}}}),
                 json.dumps({"jsonrpc": "2.0", "id": 2, "method": "ping"})], out)
        replies = [json.loads(line) for line in out.getvalue().splitlines()]
        self.assertEqual([(reply["id"], reply.get("error", {}).get("code")) for reply in replies], [(None, -32600), (2, None)])

    def test_an_unexpected_failure_is_an_internal_error(self):
        original = M.call
        M.call = lambda name, arguments, track=None: 1 / 0
        try:
            replies = self.exchange({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "status"}})
        finally:
            M.call = original
        self.assertEqual(replies[0]["error"]["code"], -32603)

    def test_real_process_speaks_only_protocol_on_stdout(self):
        requests = [
            {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
            {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "status", "arguments": {}}},
            {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "help", "arguments": {}}},
        ]
        done = subprocess.run([sys.executable, M.__file__], input="\n".join(json.dumps(r) for r in requests) + "\n",
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True, timeout=30)
        replies = sorted((json.loads(line) for line in done.stdout.splitlines()), key=lambda reply: reply["id"])
        self.assertEqual([reply["id"] for reply in replies], [1, 2, 3])
        self.assertTrue(replies[1]["result"]["isError"])
        self.assertIn("prevue", replies[2]["result"]["content"][0]["text"])


class ManifestTest(unittest.TestCase):
    def load(self, *parts):
        with open(os.path.join(PLUGIN, *parts), encoding="utf-8") as stream:
            return json.load(stream)

    def test_every_agent_carries_the_prevue_server(self):
        script = "bin/prevue-mcp"
        claude = self.load(".claude-plugin", "plugin.json")["mcpServers"]["prevue"]
        self.assertEqual((claude["command"], claude["args"]), ("sh", ["${CLAUDE_PLUGIN_ROOT}/" + script]))
        codex_file = self.load(".codex-plugin", "plugin.json")["mcpServers"]
        codex = self.load(codex_file)["mcpServers"]["prevue"]
        self.assertEqual((codex["command"], codex["args"], codex["cwd"]), ("sh", ["./" + script], "."))
        self.assertTrue({"ANDROID_HOME", "ANDROID_SDK_ROOT", "JAVA_HOME", "PREVUE_JDK", "PREVUE_HOME", "GRADLE_USER_HOME",
                         "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY"} <= set(codex["env_vars"]))
        agy = self.load("mcp_config.json")["mcpServers"]
        self.assertEqual(list(agy), ["prevue"])
        self.assertEqual((agy["prevue"]["command"], agy["prevue"]["args"]), ("sh", ["./" + script]))

    def test_launcher_starts_the_server_or_stops_without_python(self):
        launcher = str(CLI.with_name("prevue-mcp"))
        request = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "ping"}) + "\n"
        done = subprocess.run(["sh", launcher], input=request, stdout=subprocess.PIPE, universal_newlines=True, timeout=30)
        self.assertEqual(json.loads(done.stdout)["result"], {})
        empty = tempfile.mkdtemp()
        os.symlink("/usr/bin/dirname", os.path.join(empty, "dirname"))
        bare = subprocess.run(["/bin/sh", launcher], input=request, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                              universal_newlines=True, timeout=30, env={"PATH": empty})
        self.assertEqual((bare.returncode, bare.stdout), (1, ""))
        self.assertIn("python3", bare.stderr)


if __name__ == "__main__":
    unittest.main()
