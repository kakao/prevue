import ast
import json
import os
from pathlib import Path
import re
import tempfile
import unittest
from unittest import mock

from cli_source import REPO, SRC
from mcp import prevue_mcp
from clients.agent import commands, transport
from clients.agent.commands import Execution
from clients.agent.contract import COMMANDS, Refusal, all_args, validate
from clients.agent.reply import Reply
from launcher import lifecycle, prevue_plan as plan
from launcher.auth import AuthenticationFailed
from launcher.seats import Seats


class Surfaces(unittest.TestCase):
    def test_the_tools_accept_the_declared_arguments(self):
        tools = {tool["name"]: tool["inputSchema"] for tool in prevue_mcp.TOOLS if tool["name"] != "help"}
        self.assertEqual(list(tools), list(COMMANDS))
        for name, spec in COMMANDS.items():
            with self.subTest(name):
                self.assertEqual(set(tools[name]["properties"]), {arg["name"] for arg in all_args(spec)})
                self.assertFalse(tools[name]["additionalProperties"])
                self.assertTrue(prevue_mcp.call(name, {"unknown": True})["isError"])
                for arg in spec["args"]:
                    if arg["kind"] in ("number", "count"):
                        for value in ["two", True] + ([arg["min"] - 1] if "min" in arg else []) + ([arg["max"] + 1] if "max" in arg else []):
                            with self.assertRaisesRegex(Refusal, arg["name"]):
                                validate(name, {arg["name"]: value})

    def test_missing_server_is_a_tool_result(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.dict(os.environ, PREVUE_HOME=folder):
            repo = Path(folder).resolve() / "repo"
            repo.mkdir()
            (repo / "gradlew").touch(mode=0o755)
            result = prevue_mcp.call("status", {"project": str(repo)})
            self.assertFalse(result["isError"])
            answer = json.loads(result["content"][0]["text"])
            self.assertEqual((answer["exitCode"], answer["server"]), (3, False))

    def test_an_invalid_project_never_falls_back_to_another(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(Execution, "run_launcher") as ran:
            with self.assertRaises(Refusal):
                prevue_mcp.command("stop", {"project": os.path.join(folder, "gone")})
            answer = prevue_mcp.call("stop", {"project": folder})
            self.assertEqual(json.loads(answer["content"][0]["text"])["exitCode"], 2)
            ran.assert_not_called()


class Recovery(unittest.TestCase):
    def test_mcp_help_and_viewer_recovery_have_no_shell_syntax(self):
        texts = [json.dumps(prevue_mcp.TOOLS)]
        for topic in prevue_mcp.topics():
            page = prevue_mcp.call("help", {"topic": topic})["content"][0]["text"]
            texts.append(page)
            if topic in COMMANDS:
                schema = json.loads(page.splitlines()[0].split(": ", 1)[1])
                self.assertEqual(set(schema["properties"]), {arg["name"] for arg in all_args(COMMANDS[topic])})
            for line in page.splitlines():
                if line.strip().startswith('{"tool":'):
                    call = json.loads(line)
                    arguments = call["arguments"]
                    if "project" in arguments:
                        arguments["project"] = tempfile.gettempdir()
                    prevue_mcp.command(call["tool"], arguments)
        for lang in ("ko", "en"):
            texts.append((SRC / f"clients/viewer/assets/strings/{lang}.json").read_text())
        for text in texts:
            self.assertNotRegex(text, r"\bprevue (?:[a-z]+|<)|--[a-z]|outside the sandbox")

    def test_unauthenticated_server_never_starts_or_opens(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.dict(os.environ, PREVUE_PORT="12345"):
            file = Path(folder).resolve() / "Preview.kt"
            file.touch()
            for name, args in [("show", {"target": str(file)}), ("open", {"project": folder}), ("status", {"project": folder})]:
                with self.subTest(name), mock.patch.object(Seats, "request", return_value=("", "401", 22)), \
                        mock.patch.object(Execution, "start") as start, mock.patch.object(commands, "open_viewer") as opened:
                    answer = json.loads(prevue_mcp.call(name, args)["content"][0]["text"])
                    self.assertTrue(answer["authenticationFailed"])
                    self.assertEqual(answer["outcome"], "Blocked")
                    self.assertNotIn("nextCall", answer)
                    start.assert_not_called()
                    opened.assert_not_called()

    def test_only_a_rejection_for_the_selected_repository_blocks_startup(self):
        with tempfile.TemporaryDirectory() as folder:
            seats = Seats("/install", Path(folder), 12345)
            session = Path(folder)
            with mock.patch.object(seats, "ports", return_value=["12345"]), mock.patch.object(seats, "alive", return_value=[]), \
                    mock.patch("launcher.seats.auth.selected", return_value=session), mock.patch.object(seats, "request") as probe:
                probe.side_effect = [("", "401", 22), ("", "401", 22), ("", "000", 7)]
                (session / "target").write_text(json.dumps(["/install", "/dump", None, "repo"]))
                with self.assertRaises(AuthenticationFailed):
                    seats.choose("repo")
                self.assertTrue(seats.choose("other"))

    def test_recent_app_rejected_across_installations_of_the_same_release(self):
        with tempfile.TemporaryDirectory() as folder:
            root = "/codex/plugins/cache/prevue/prevue/0.27.0"
            other = "/claude/plugins/cache/prevue/prevue/0.27.0"
            seats = Seats(root, Path(folder), 12345)
            seats.directory.mkdir()
            seats.mark_recent("repo", "12345")
            (seats.directory / "target").write_text(json.dumps([other, "/dump", None, "repo"]))
            status = json.dumps({"root": root, "overlay": "/.prevue/projects/repo/app", "module": ":other"})
            with mock.patch("launcher.seats.auth.selected", return_value=seats.directory), \
                    mock.patch.object(seats, "probe", return_value=(["12346\t" + status], ["12345"])), \
                    mock.patch.object(seats, "alive", return_value=[]):
                with self.assertRaises(AuthenticationFailed):
                    seats.choose("repo")
                with self.assertRaises(AuthenticationFailed):
                    seats.choose("repo", ":rejected")
                self.assertEqual(seats.choose("repo", ":other"), "12346")

    def test_open_distinguishes_viewer_authentication_from_browser_failure(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.dict(os.environ, PREVUE_PORT="12345", CODEX_SANDBOX="", NO_OPEN=""), \
                mock.patch.object(transport, "alive", return_value=True), mock.patch("shutil.which", return_value="open"), \
                mock.patch("launcher.auth.current", return_value=Path(folder)), mock.patch("subprocess.run") as launch:
            for response in [("", "401", 22), ("", "200", 0)]:
                with self.subTest(response=response), mock.patch("launcher.auth.request", return_value=response):
                    result = prevue_mcp.call("open", {"project": folder})
                    answer = json.loads(result["content"][0]["text"])
                    self.assertTrue(answer["authenticationFailed"])
                    self.assertEqual(answer["exitCode"], 3)
                    self.assertNotIn("opened", answer)
                    launch.assert_not_called()

    def test_open_failure_is_terminal(self):
        with mock.patch.dict(os.environ, PREVUE_PORT="12345"), mock.patch.object(transport, "alive", return_value=True), \
                mock.patch.object(commands, "open_viewer", return_value=False):
            answer = json.loads(prevue_mcp.call("open", {"project": tempfile.gettempdir()})["content"][0]["text"])
            self.assertFalse(answer["opened"])
            self.assertIn("stop", answer["message"])
            self.assertNotIn("nextCall", answer)

    def test_recovery_preserves_approval_and_resource_provider(self):
        file = "/repo/Lib.kt"
        raw = json.dumps({"stale": {"compile": {"remedyCall": plan.call("doctor", file=file)}, "resources": {}}})
        self.assertEqual(plan.restart_stale(raw, "/repo/Other.kt"), ["resources"])
        for stale, ask in [(["resources"], False), (plan.restart_stale(raw, file), True), (["compile"], True)]:
            result, _ = plan.doctor({"module": ":lib", "classpath": "/cp", "resourcesFrom": ":app", "resourcesClasspath": "/app"},
                                    0, True, "", file, ":lib", False, "", {}, dstale=stale)
            self.assertEqual("ask" in result, ask)
            self.assertEqual(result["nextCall"], plan.call("warmup", file=file, resourcesFrom=":app"))
            prevue_mcp.command("warmup", result["nextCall"]["arguments"])

    def test_blocked_network_has_no_retry_instruction(self):
        result, _ = plan.doctor({}, 0, False, "", "/A.kt", "", True, "blocked", {})
        self.assertTrue(result["networkBlocked"])
        self.assertIn("tell", result)
        self.assertNotIn("nextCall", result)


class Forwarding(unittest.TestCase):
    def test_a_plain_command_needs_only_its_declaration(self):
        spec = dict(COMMANDS["card"], name="ping", route={"method": "POST", "path": "/ping"}, runs="server", rules=[],
                    args=[{"name": "noteText", "kind": "text", "required": True}])
        with mock.patch.dict(COMMANDS, ping=spec):
            given = validate("ping", {"noteText": "안녕", "project": tempfile.gettempdir()})
            with mock.patch.object(transport, "send", return_value=Reply("{}")) as sent:
                self.assertEqual(commands.run("ping", given, commands.call_of("/", {}), "9009").data, {"exitCode": 0})
            self.assertEqual(prevue_mcp.command("ping", {"noteText": "안녕", "project": tempfile.gettempdir()}), (given, tempfile.gettempdir()))
        self.assertEqual(sent.call_args.args[1:4], ("9009", "ping", given))


class Transport(unittest.TestCase):
    def asked(self, command, given, answer=("{}", "200", 0), **call):
        seats = Seats("/install", Path(tempfile.gettempdir()), 12345)
        with mock.patch.object(seats, "request", return_value=answer) as request:
            reply = transport.send(seats, "9009", command, given, commands.call_of("/", {}, **call))
        return request.call_args.args, reply

    def test_show_outlasts_the_first_drawing_and_the_wait_together(self):
        (_, path, limit, body), _ = self.asked("show", {"target": "/A.kt", "timeout": 110, "lang": "ko"})
        self.assertEqual((path, limit, json.loads(body)), ("/show", 230, {"target": "/A.kt", "timeout": 110, "by": "agent"}))

    def test_detail_is_asked_only_where_it_is_declared(self):
        for command, sent in (("wait", True), ("card", None)):
            (_, _, _, body), _ = self.asked(command, {"index": 0}, detail=True)
            self.assertEqual(json.loads(body).get("detail"), sent, command)

    def test_the_exit_code_is_the_one_in_the_answer(self):
        rows = [("wait", '{"exitCode":1}', "200", 1), ("touch", '{"exitCode":2}', "409", 2), ("selection", '{"exitCode":1}', "404", 1),
                ("wait", "{}", "422", 1), ("board", "{}", "200", 0)]
        for command, raw, status, code in rows:
            with self.subTest(command, raw=raw):
                self.assertEqual(self.asked(command, {}, (raw, status, 0))[1].code, code)

    def test_an_answer_that_is_not_from_the_server_is_no_reply(self):
        for command, answer in (("board", ("<html>", "404", 0)), ("board", ("", "000", 7)), ("show", ("", "000", 28))):
            with self.subTest(command, answer=answer):
                self.assertIsNone(self.asked(command, {}, answer)[1])


class HandWritten(unittest.TestCase):
    ALLOWED = {
        "clients/agent/commands.py": {"show", "previews", "open", "status", "selection", "log"},
        "clients/agent/discovery.py": {"doctor", "setup", "warmup", "paths", "stop", "previews"},
        "launcher/lifecycle.py": {"doctor", "setup", "warmup", "start", "stop", "paths", "log", "open", "show"},
        "launcher/prevue_background.py": {"show", "start", "log"},
        "launcher/prevue_plan.py": {"show", "doctor", "warmup", "setup", "start", "previews"},
        "launcher/prevue_prepare.py": {"warmup", "start", "status", "show"},
        "launcher/prevue_result.py": {"show", "wait", "reload", "render", "card", "warmup", "setup", "board", "focus", "touch", "scroll", "type", "start"},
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
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
                if node.func.attr in ("get", "pop") or (node.func.attr == "which" and isinstance(node.func.value, ast.Name)
                                                       and node.func.value.id == "shutil"):
                    keys.update(node.args[:1])
        return {node.value for node in ast.walk(tree) if isinstance(node, ast.Constant) and node not in keys and node.value in list(COMMANDS)}

    def test_command_names_are_written_by_hand_only_where_listed(self):
        found = {}
        for path in sorted([*SRC.glob("mcp/*.py"), *SRC.glob("clients/agent/*.py"), *SRC.glob("launcher/*.py")]):
            names = self.written(path)
            if names:
                found[path.relative_to(SRC).as_posix()] = names
        self.assertEqual({file: sorted(names - self.ALLOWED.get(file, set())) for file, names in found.items()
                          if names - self.ALLOWED.get(file, set())}, {})

    def test_the_launcher_reads_no_command_arguments(self):
        flags = {"--" + re.sub("[A-Z]", lambda match: "-" + match[0].lower(), arg["name"])
                 for spec in COMMANDS.values() for arg in all_args(spec)}
        sent_to_the_server = {flag for _, flag in lifecycle.SERVER_FLAGS} | {"--port", "--root", "--viewer"}
        for path in sorted(SRC.glob("launcher/*.py")):
            tree = ast.parse(path.read_text(encoding="utf-8"))
            found = {node.value for node in ast.walk(tree) if isinstance(node, ast.Constant) and node.value in flags}
            allowed = sent_to_the_server if path.name == "lifecycle.py" else set()
            with self.subTest(path.name):
                self.assertLessEqual(found, allowed | {"--offline"})

    def test_the_server_flags_are_the_declared_ones(self):
        declared = {arg["name"] for arg in COMMANDS["start"]["args"]}
        self.assertEqual(set(dict(lifecycle.SERVER_FLAGS)), declared - {"noOpen"})
        self.assertEqual(lifecycle.server_flags({"classpath": "/cp.json", "show": "/A.kt", "watch": ["/a", "/b"], "noWatch": True, "idle": "5m", "noOpen": True}),
                         ["--classpath", "/cp.json", "--show", "/A.kt", "--watch", "/a", "--watch", "/b", "--no-watch", "--idle", "5m"])


class Callers(unittest.TestCase):
    FOUND = {
        ("tools/nfr_bench.mts", "tool"), ("tools/nfr_bench.mts", "body"), ("tools/edit_latency.mts", "tool"), ("tools/android_cli_latency.mts", "tool"),
        ("tools/viewer-up.mts", "tool"), ("tools/survey.mts", "body"), ("tools/board-check.mts", "tool"), ("tools/board-check.mts", "body"),
        ("fixtures/pearl-demo/stage.mts", "tool"), ("tools/resize-drag-lag.mjs", "body"),
        ("tools/readme-shots.mjs", "tool"), ("tests/viewer/workspace.mjs", "body"), ("tests/viewer/tabs.mjs", "body"),
        ("tests/viewer/resize.mjs", "body"), ("tests/viewer/system-bars.mjs", "tool"), ("tools/stop-worktree.mts", "tool"), ("tools/setup-offline.mts", "tool"),
    }
    ROUTES = {spec["route"]["path"]: name for name, spec in COMMANDS.items() if (spec.get("route") or {}).get("method") == "POST"}
    VIEWER = {route["path"]: route for route in json.loads((SRC / "contract/viewer.json").read_text())["routes"] if route["method"] == "POST"}
    VALUE = type("Value", (str,), {})("1")

    def body(self, path, keys):
        if keys is not None and isinstance(path, str) and path.startswith(("/viewer/", "/stream/")) and path not in self.VIEWER:
            return f"unknown viewer POST {path}"
        if keys is not None and path in self.VIEWER:
            route = self.VIEWER[path]
            fields = route.get("body", {})
            unknown = set(keys) - fields.keys()
            missing = {key for key, field in fields.items() if not field.get("optional")} - set(keys)
            if unknown or missing:
                return f"{path}: unknown {sorted(unknown)}, missing {sorted(missing)}"
            if "variants" in route and not any(
                variant["required"] in keys and set(keys) <= {variant["required"], *variant["optional"]}
                for variant in route["variants"]
            ):
                return f"{path}: invalid combination {sorted(keys)}"
            return ""
        name = self.ROUTES.get(path)
        if name is None or keys is None:
            return None
        unknown = set(keys) - {arg["name"] for arg in all_args(COMMANDS[name])} - {"by"}
        return "%s takes no %s" % (path, sorted(unknown)) if unknown else ""

    def tool(self, name, keys):
        if name not in COMMANDS or keys is None:
            return None
        spec = COMMANDS[name]
        unknown = set(keys) - {arg["name"] for arg in all_args(spec)}
        missing = {arg["name"] for arg in spec["args"] if arg["required"]} - set(keys)
        if unknown or missing:
            return f"{name}: unknown {sorted(unknown)}, missing {sorted(missing)}"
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
            elif name in ("request", "checked", "prevue", "checkout") and args and isinstance(args[0], ast.Constant):
                if name == "checkout" and len(args) == 2 and isinstance(args[1], ast.Dict):
                    keys = [key.value for key in args[1].keys if isinstance(key, ast.Constant)]
                elif len(args) == 1 and all(item.arg for item in node.keywords):
                    controls = {"request": {"timeout"}, "prevue": {"watch", "check"}}.get(name, set())
                    keys = [item.arg for item in node.keywords if item.arg not in controls]
                else:
                    continue
                yield "tool", node.lineno, self.tool(args[0].value, keys)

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
        for call in re.finditer(r"\b(post|prevue|previewCards|execute|checked|request|argv)\(", text):
            line, args = text.count("\n", 0, call.start()) + 1, self.elements(text, call.end(), ")")
            if call.group(1) == "post" and len(args) == 1:
                yield "body", line, self.body(self.word(args[0]), [])
                continue
            if len(args) < 2 or not args[1].startswith("{") or not args[1].endswith("}"):
                continue
            fields = self.elements(args[1], 1, "}")
            if any(field.startswith("...") for field in fields):
                continue
            keys = [re.match(r"['\"]?([\w$]+)", field).group(1) for field in fields]
            kind, check = ("body", self.body) if call.group(1) == "post" else ("tool", self.tool)
            yield kind, line, check(self.word(args[0]), keys)

    def calls(self):
        for folder in ("tools", "tests/viewer", "fixtures/pearl-demo"):
            for path in sorted((REPO / folder).rglob("*")):
                if path.name == "stop-worktree.py" and path.read_text().startswith("#!/bin/sh"):
                    continue
                if path.suffix in (".py", ".mjs", ".mts") and "node_modules" not in path.parts:
                    read = self.python if path.suffix == ".py" else self.javascript
                    for kind, line, problem in read(path.read_text(encoding="utf-8")):
                        if problem is not None:
                            yield "%s:%d" % (path.relative_to(REPO), line), kind, problem

    def test_tools_and_viewer_checks_call_commands_as_declared(self):
        calls = list(self.calls())
        self.assertEqual([(where, problem) for where, _, problem in calls if problem], [])
        self.assertEqual(self.FOUND - {(where.rpartition(":")[0], kind) for where, kind, _ in calls}, set())

    def test_viewer_examples_use_viewer_keys_and_resize_variants(self):
        self.assertEqual(self.body("/viewer/touch", ["x", "y", "type"]), "")
        self.assertEqual(self.body("/viewer/resize", ["size"]), "")
        self.assertEqual(self.body("/viewer/resize", ["device", "orientation"]), "")
        self.assertTrue(self.body("/viewer/touch", ["x", "y", "action"]))
        self.assertTrue(self.body("/viewer/touch", ["x"]))
        self.assertTrue(self.body("/viewer/resize", ["size", "device"]))
        self.assertTrue(self.body("/viewer/resize", ["orientation"]))
        self.assertTrue(self.body("/viewer/unknown", []))

    def test_viewer_replies_match_recorded_examples(self):
        folder = SRC / "server/app/src/test/contract"
        for route in self.VIEWER.values():
            for file in folder.glob(f"viewer.{route['name']}*.json"):
                recorded = json.loads(file.read_text())
                self.assertEqual(recorded["status"], 200, file.name)
                example = recorded["example"]
                self.assertNotIn("exitCode", example, file.name)
                if route["completion"] == "accepted":
                    self.assertEqual(example, {"ok": True}, file.name)
                elif route["reply"] == "open" and not example["ok"]:
                    self.assertIn("message", example, file.name)
                elif route["reply"] == "point" and example["ok"]:
                    self.assertIn("ref", example, file.name)

    def test_a_call_the_declaration_no_longer_takes_is_caught(self):
        for read, text in [(self.python, 'self.post("/focus", {"index": 0, "interactive": True, "by": "nfr"})'),
                           (self.javascript, 'await post("/focus", { index: 0, interactive: true, size: "original" });'),
                           (self.python, 'prevue("stop", file=BOARD)'),
                           (self.javascript, 'prevue("stop", { file })'),
                           (self.python, 'self.request("start", classpath=dump, watched=spike)'),
                           (self.javascript, "prevue('warmup', { file, varient: 'debug' })")]:
            with self.subTest(text):
                self.assertTrue([problem for _, _, problem in read(text) if problem])

    def test_a_call_it_cannot_read_is_left_out(self):
        for read, text in [(self.python, 'post("/focus", {"index": 0, **extra})'), (self.python, 'prevue(*argv)'),
                           (self.javascript, "post('/focus', { index, ...(device ? { device } : {}) })"), (self.javascript, "prevue('warmup', { file, ...extra })")]:
            with self.subTest(text):
                self.assertEqual([problem for _, _, problem in read(text) if problem is not None], [])


if __name__ == "__main__":
    unittest.main()
