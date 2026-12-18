import ast
import contextlib
import io
import json
import os
from pathlib import Path
import re
import tempfile
import unittest
from unittest import mock

from cli_source import REPO, SRC
from clients.cli import main
from clients.mcp import prevue_mcp
from clients.sdk import commands
from clients.sdk.client import Client, Reply
from clients.sdk.contract import COMMANDS, Refusal, all_args, parse, validate
from launcher import lifecycle

VALID = {
    "show": ["demo.X"], "wait": [], "close": ["demo.X"], "previews": ["--of", "X"], "board": [], "card": ["0"], "reload": [],
    "render": [], "selection": [], "focus": ["0"], "touch": ["--at", "A.kt:1"], "scroll": [], "type": ["글자"], "open": [],
    "doctor": ["A.kt"], "start": ["--classpath", "/cp.json"], "setup": [], "warmup": [], "status": [], "log": [], "paths": [], "stop": [],
}


class Surfaces(unittest.TestCase):
    def test_every_command_and_argument_is_in_the_cli_the_tools_and_the_help(self):
        tools = {tool["name"]: tool["inputSchema"]["properties"] for tool in prevue_mcp.TOOLS if tool["name"] != "help"}
        self.assertEqual(list(tools), list(COMMANDS))
        for name, spec in COMMANDS.items():
            with self.subTest(name):
                self.assertEqual(set(tools[name]), {arg["name"] for arg in all_args(spec)})
                page = main.help_text(name)
                self.assertTrue(page.startswith("\n".join(spec["usage"]) + "\n"))
                for arg in spec["args"]:
                    self.assertIn(arg.get("flag", ""), page.partition("\n\n")[0])
                for line in spec["usage"]:
                    self.assertEqual("--project " in line, spec["takesProject"])
                self.assertIn("\n  %s " % name, main.help_text("index"))

    def test_every_valid_call_is_read(self):
        self.assertEqual(set(VALID), set(COMMANDS))
        for name, words in VALID.items():
            with self.subTest(name):
                parse(name, words + ["--lang", "ko"] + (["--project", tempfile.gettempdir()] if COMMANDS[name]["takesProject"] else []))


class Refusals(unittest.TestCase):
    def refuses(self, name, words):
        with self.assertRaises(Refusal, msg=(name, words)) as caught:
            parse(name, words)
        return str(caught.exception)

    def test_every_command_refuses_an_unknown_option(self):
        for name, words in VALID.items():
            if name != "type":
                with self.subTest(name):
                    self.assertIn("--bogus", self.refuses(name, words + ["--bogus"]))

    def test_every_command_refuses_a_left_over_argument(self):
        repeated = {name for name, spec in COMMANDS.items() if any(arg["kind"] == "files" for arg in spec["args"])}
        for name in set(VALID) - repeated:
            with self.subTest(name):
                self.refuses(name, VALID[name] + ["남음"] * 4)

    def test_a_left_over_path_is_told_to_go_with_project(self):
        self.assertIn("--project", self.refuses("stop", [__file__]))
        self.assertNotIn("--project", self.refuses("stop", ["/없는/A.kt"]))

    def test_every_number_refuses_letters_and_its_limits(self):
        for name, spec in COMMANDS.items():
            for arg in spec["args"]:
                if arg["kind"] not in ("count", "number"):
                    continue
                words = [word for word in VALID[name] if word != "0"]
                lead = [arg["flag"]] if "flag" in arg else []
                with self.subTest(name, arg=arg["name"]):
                    self.refuses(name, words + lead + ["abc"])
                    if "max" in arg:
                        self.refuses(name, words + lead + [str(arg["max"] + 1)])

    def test_every_option_refuses_to_end_without_a_value(self):
        for name, spec in COMMANDS.items():
            for arg in all_args(spec):
                if "flag" in arg and arg["kind"] != "switch" and name != "type":
                    with self.subTest(name, arg=arg["name"]):
                        self.assertIn(arg["flag"], self.refuses(name, VALID[name] + [arg["flag"]]))

    def test_arguments_that_do_not_go_together(self):
        for name, words in (("focus", ["0", "--on", "--off"]), ("stop", ["--mine", "--all"]), ("previews", []), ("touch", []),
                            ("touch", ["1"]), ("touch", ["1", "2", "--at", "A.kt:1"]), ("touch", ["--at", "A.kt:1", "--thumb"]),
                            ("show", ["demo.X", "--param", "x"]), ("show", []), ("start", []), ("card", [])):
            with self.subTest(name, words=words):
                self.assertTrue(self.refuses(name, words))

    def outcome(self, *words):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()), mock.patch.dict(os.environ):
            code = main.main(list(words))
        return code, json.loads(out.getvalue())

    def test_a_project_that_is_not_a_repository_never_falls_back_to_another(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(Client, "run_lifecycle") as ran:
            for project in (folder, os.path.join(folder, "gone")):
                with self.subTest(project):
                    code, answer = self.outcome("stop", "--project", project)
                    self.assertEqual((code, answer["ok"]), (2, False))
            ran.assert_not_called()

    def test_setup_points_at_warmup_only_when_given_something_for_it(self):
        for words in (["--lang", "ko_KR"], ["--offline", "--lang"], ["--port"], ["--project", tempfile.gettempdir()]):
            with self.subTest(words):
                code, answer = self.outcome("setup", *words)
                self.assertEqual(code, 2)
                self.assertNotIn("nextCall", answer)

    def test_a_command_that_does_not_use_project_refuses_it(self):
        for name, spec in COMMANDS.items():
            if not spec["takesProject"]:
                with self.subTest(name):
                    self.assertIn("--project", self.refuses(name, VALID[name] + ["--project", tempfile.gettempdir()]))

    def test_the_cli_says_why_shows_the_usage_and_ends_with_two(self):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err), mock.patch.dict(os.environ):
            code = main.main(["status", "--bogus"])
        self.assertEqual(code, 2)
        self.assertEqual(json.loads(out.getvalue()), {"ok": False, "exitCode": 2, "error": "status has no option --bogus"})
        self.assertEqual(err.getvalue(), "prevue status [--project <directory>]\n")


class Values(unittest.TestCase):
    def test_words_become_the_values_the_server_takes(self):
        self.assertEqual(parse("scroll", ["-.5", "--horizontal"]), {"amount": -0.5, "horizontal": True})
        self.assertEqual(parse("scroll", ["2"]), {"amount": 2})
        self.assertEqual(parse("touch", ["long", "10", "20.5", "--thumb", "--no-settle"]),
                         {"action": "long", "x": 10, "y": 20.5, "thumb": True, "noSettle": True})
        self.assertEqual(parse("render", ["--at", "300ms"]), {"at": 300})
        self.assertEqual(parse("show", ["demo.X", "--param", "a=1", "--param", "b=x=y", "--timeout", "7s"]),
                         {"target": "demo.X", "params": {"a": "1", "b": "x=y"}, "timeout": 7})
        self.assertEqual(parse("type", ["--timeout"]), {"text": "--timeout"})

    def test_relative_paths_become_absolute(self):
        with tempfile.TemporaryDirectory() as folder:
            real = os.path.realpath(folder)
            Path(real, "A.kt").touch()
            with contextlib.ExitStack() as stack:
                stack.callback(os.chdir, os.getcwd())
                os.chdir(real)
                self.assertEqual(parse("show", ["A.kt"])["target"], os.path.join(real, "A.kt"))
                self.assertEqual(parse("show", ["demo.A"])["target"], "demo.A")
                for shown, read in (("A.kt#2", os.path.join(real, "A.kt#2")), ("demo.A#2", "demo.A#2"), ("B.kt#2", "B.kt#2")):
                    self.assertEqual(parse("start", ["--classpath", "/cp.json", "--show", shown])["show"], read)
                self.assertEqual(parse("wait", ["B.kt"])["files"], [os.path.join(real, "B.kt")])

    def test_tools_and_words_give_the_same_values(self):
        for name, words, arguments in (
                ("focus", ["2", "--device", "fold8", "--folded"], {"index": 2, "device": "fold8", "folded": True}),
                ("focus", ["2", "--off"], {"index": 2, "on": False}),
                ("wait", ["/a/B.kt"], {"files": ["/a/B.kt"]}),
                ("card", ["1"], {"index": 1, "force": False})):
            with self.subTest(name, words=words):
                self.assertEqual(parse(name, words), validate(name, arguments))


class Forwarding(unittest.TestCase):
    def test_a_plain_command_needs_only_its_declaration(self):
        spec = dict(COMMANDS["card"], name="ping", route={"method": "POST", "path": "/ping"}, runs="server", rules=[],
                    args=[{"name": "noteText", "kind": "text", "flag": "--note-text", "required": True}])
        client = mock.Mock(spec=Client)
        client.request.return_value = Reply("{}")
        with mock.patch.dict(COMMANDS, ping=spec):
            client.resolve.return_value = None
            given = parse("ping", ["--note-text", "안녕", "--project", tempfile.gettempdir()])
            with mock.patch.object(commands, "Client", return_value=client):
                self.assertEqual(commands.run("ping", given, commands.call_of("/", {})).data, {"exitCode": 0})
            self.assertEqual(prevue_mcp.command("ping", {"noteText": "안녕", "project": tempfile.gettempdir()}), (given, tempfile.gettempdir()))
        client.request.assert_called_once_with("ping", given)


class Transport(unittest.TestCase):
    def asked(self, command, given, answer=("{}", "200", 0), **call):
        with mock.patch.dict(os.environ, PREVUE_HOME=tempfile.gettempdir()):
            client = Client(commands.call_of("/", {}, **call), "9009")
        with mock.patch.object(client.seats, "request", return_value=answer) as request:
            reply = client.request(command, given)
        return request.call_args.args, reply

    def test_show_outlasts_the_first_drawing_and_the_wait_together(self):
        (_, path, limit, body), _ = self.asked("show", {"target": "/A.kt", "timeout": 110, "lang": "ko"})
        self.assertEqual((path, limit, json.loads(body)), ("/show", 230, {"target": "/A.kt", "timeout": 110, "by": "cli"}))

    def test_detail_is_asked_only_where_it_is_declared(self):
        for command, sent in (("wait", True), ("card", None)):
            (_, _, _, body), _ = self.asked(command, {"index": 0}, detail=True)
            self.assertEqual(json.loads(body).get("detail"), sent, command)

    def test_the_exit_code_is_the_one_in_the_answer(self):
        rows = [("wait", '{"exitCode":1}', "200", 1), ("touch", '{"exitCode":2}', "409", 2), ("selection", '{"exitCode":1}', "404", 1),
                ("wait", "{}", "422", 1), ("board", "{}", "200", 0), ("board", "<html>", "404", 3)]
        for command, raw, status, code in rows:
            with self.subTest(command, raw=raw):
                self.assertEqual(self.asked(command, {}, (raw, status, 0))[1].code, code)


class HandWritten(unittest.TestCase):
    ALLOWED = {
        "clients/sdk/commands.py": {"show", "previews", "open", "status", "selection", "log"},
        "clients/sdk/client.py": {"doctor", "setup", "warmup", "paths", "stop", "previews"},
        "launcher/lifecycle.py": {"doctor", "setup", "warmup", "start", "stop", "paths", "log", "open", "show"},
        "launcher/prevue_background.py": {"show", "start", "log"},
        "launcher/prevue_plan.py": {"show", "doctor", "warmup", "setup", "start", "previews"},
        "launcher/prevue_prepare.py": {"warmup", "start", "open", "status", "show"},
        "launcher/prevue_result.py": {"show", "wait", "reload", "render", "card", "warmup", "setup"},
        "launcher/seats.py": {"show"},
        "launcher/worker.py": {"start"},
    }

    def written(self, path):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        keys = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Subscript):
                keys.add(node.slice)
            if isinstance(node, ast.Dict) and path.name not in ("commands.py", "prevue_plan.py"):
                keys.update(node.keys)
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr in ("get", "pop"):
                keys.update(node.args[:1])
        return {node.value for node in ast.walk(tree) if isinstance(node, ast.Constant) and node not in keys and node.value in list(COMMANDS)}

    def test_command_names_are_written_by_hand_only_where_listed(self):
        found = {}
        for path in sorted([*SRC.glob("clients/cli/*.py"), *SRC.glob("clients/mcp/*.py"), *SRC.glob("clients/sdk/*.py"), *SRC.glob("launcher/*.py")]):
            names = self.written(path)
            if names:
                found[str(path.relative_to(SRC))] = names
        self.assertEqual({file: sorted(names - self.ALLOWED.get(file, set())) for file, names in found.items()
                          if names - self.ALLOWED.get(file, set())}, {})

    def test_the_launcher_reads_no_command_arguments(self):
        flags = {arg["flag"] for spec in COMMANDS.values() for arg in all_args(spec) if "flag" in arg}
        sent_to_the_server = {flag for _, flag in lifecycle.SERVER_FLAGS} | {"--port", "--root", "--viewer"}
        for path in sorted(SRC.glob("launcher/*.py")):
            tree = ast.parse(path.read_text(encoding="utf-8"))
            found = {node.value for node in ast.walk(tree) if isinstance(node, ast.Constant) and node.value in flags}
            allowed = sent_to_the_server if path.name == "lifecycle.py" else set()
            with self.subTest(path.name):
                self.assertLessEqual(found, allowed | {"--offline"})

    def test_the_server_flags_are_the_declared_ones(self):
        declared = {arg["name"]: arg["flag"] for arg in COMMANDS["start"]["args"]}
        self.assertEqual(dict(lifecycle.SERVER_FLAGS), {name: flag for name, flag in declared.items() if name != "noOpen"})
        self.assertEqual(lifecycle.server_flags({"classpath": "/cp.json", "show": "/A.kt", "watch": ["/a", "/b"], "noWatch": True, "idle": "5m", "noOpen": True}),
                         ["--classpath", "/cp.json", "--show", "/A.kt", "--watch", "/a", "--watch", "/b", "--no-watch", "--idle", "5m"])


class Callers(unittest.TestCase):
    FOUND = {
        ("tools/nfr_bench.py", "cli"), ("tools/nfr_bench.py", "body"), ("tools/edit_latency.py", "cli"), ("tools/android_cli_latency.py", "cli"),
        ("tools/viewer-up.py", "cli"), ("tools/survey.py", "body"), ("tools/literal_check.py", "cli"), ("tools/literal_check.py", "body"),
        ("tools/resource_check.py", "cli"), ("tools/resource_check.py", "body"), ("tools/resize-drag-lag.mjs", "body"),
        ("tools/readme-shots.mjs", "cli"), ("tests/viewer/workspace.mjs", "body"), ("tests/viewer/tabs.mjs", "body"),
        ("tests/viewer/system-bars.mjs", "cli"),
    }
    ROUTES = {spec["route"]["path"]: name for name, spec in COMMANDS.items() if (spec.get("route") or {}).get("method") == "POST"}
    VALUE = type("Value", (str,), {})("1")

    def body(self, path, keys):
        name = self.ROUTES.get(path)
        if name is None or keys is None:
            return None
        unknown = set(keys) - {arg["name"] for arg in all_args(COMMANDS[name])} - {"by"}
        return "%s takes no %s" % (path, sorted(unknown)) if unknown else ""

    def cli(self, words):
        if not words or words[0] not in COMMANDS or None in words:
            return None
        paths = {arg["flag"] for arg in all_args(COMMANDS[words[0]]) if arg["kind"] == "path" and "flag" in arg}
        words = [str(REPO) if word is self.VALUE and before in paths else word for before, word in zip([None, *words], words)]
        try:
            parse(words[0], words[1:])
        except Refusal as refusal:
            return "%s: %s" % (" ".join(words), refusal)
        return ""

    def python(self, text):
        for node in ast.walk(ast.parse(text)):
            if not isinstance(node, ast.Call):
                continue
            name, args = getattr(node.func, "attr", getattr(node.func, "id", None)), node.args
            if name == "post" and len(args) == 2 and isinstance(args[0], ast.Constant) and isinstance(args[1], ast.Dict):
                keys = args[1].keys
                readable = all(isinstance(key, ast.Constant) for key in keys)
                yield "body", node.lineno, self.body(args[0].value, [key.value for key in keys] if readable else None)
            elif name in ("cli", "prevue") and args:
                yield "cli", node.lineno, self.cli([None if isinstance(arg, ast.Starred) else arg.value if isinstance(arg, ast.Constant)
                                                    and isinstance(arg.value, str) else self.VALUE for arg in args])

    @staticmethod
    def elements(text, start, close):
        items, item, depth, quote = [], "", 0, None
        for i in range(start, len(text)):
            c = text[i]
            if quote:
                quote = None if c == quote and text[i - 1] != "\\" else quote
            elif c in "'\"`":
                quote = c
            elif c in "([{":
                depth += 1
            elif c in ")]}" and depth:
                depth -= 1
            elif c == close:
                return [x.strip() for x in [*items, item] if x.strip()]
            elif c == "," and not depth:
                items, item = [*items, item], ""
                continue
            item += c
        return []

    def word(self, element):
        if element.startswith("..."):
            return None
        quoted = re.fullmatch(r"'([^']*)'|\"([^\"]*)\"", element)
        return next(group for group in quoted.groups() if group is not None) if quoted else self.VALUE

    def javascript(self, text):
        for call in re.finditer(r"\b(post|prevue|run|execFile)\(", text):
            line, args = text.count("\n", 0, call.start()) + 1, self.elements(text, call.end(), ")")
            if call.group(1) == "post":
                if len(args) == 2 and args[1].startswith("{") and args[1].endswith("}"):
                    fields = self.elements(args[1], 1, "}")
                    keys = None if any(field.startswith("...") for field in fields) else [re.match(r"['\"]?([\w$]+)", field).group(1) for field in fields]
                    yield "body", line, self.body(self.word(args[0]), keys)
                continue
            for at, arg in enumerate(args[:2]):
                if arg.startswith("["):
                    yield "cli", line, self.cli([self.word(element) for element in self.elements(arg, 1, "]")])
                    break
                if self.word(arg) in COMMANDS:
                    yield "cli", line, self.cli([self.word(element) for element in args[at:]])
                    break

    def calls(self):
        for folder in ("tools", "tests/viewer"):
            for path in sorted((REPO / folder).rglob("*")):
                if path.suffix in (".py", ".mjs") and "node_modules" not in path.parts:
                    read = self.python if path.suffix == ".py" else self.javascript
                    for kind, line, problem in read(path.read_text(encoding="utf-8")):
                        if problem is not None:
                            yield "%s:%d" % (path.relative_to(REPO), line), kind, problem

    def test_tools_and_viewer_checks_call_commands_as_declared(self):
        calls = list(self.calls())
        self.assertEqual([(where, problem) for where, _, problem in calls if problem], [])
        self.assertEqual(self.FOUND - {(where.rpartition(":")[0], kind) for where, kind, _ in calls}, set())

    def test_a_call_the_declaration_no_longer_takes_is_caught(self):
        for read, text in [(self.python, 'self.post("/focus", {"index": 0, "interactive": True, "by": "nfr"})'),
                           (self.javascript, 'await post("/focus", { index: 0, interactive: true, size: "original" });'),
                           (self.python, 'prevue("stop", BOARD)'),
                           (self.javascript, 'prevue(repo, "stop", file)'),
                           (self.python, 'self.cli("start", "--classpath", dump, "--watched", spike)'),
                           (self.javascript, "run(['warmup', file, '--varient', 'debug'])")]:
            with self.subTest(text):
                self.assertTrue([problem for _, _, problem in read(text) if problem])

    def test_a_call_it_cannot_read_is_left_out(self):
        for read, text in [(self.python, 'post("/focus", {"index": 0, **extra})'), (self.python, 'prevue(*argv)'),
                           (self.javascript, "post('/focus', { index, ...(device ? { device } : {}) })"), (self.javascript, "run(['warmup', ...extra])")]:
            with self.subTest(text):
                self.assertEqual([problem for _, _, problem in read(text) if problem is not None], [])


if __name__ == "__main__":
    unittest.main()
