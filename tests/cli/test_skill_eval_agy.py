"""tools/skill-eval-agy.py — agy 를 격리한 설정 폴더로만 부르고, 전역 prevue 플러그인이 가리면 알아채는가. 실행: python3 -m unittest discover -s tests/cli"""

import importlib.util
import json
import os
import sqlite3
import sys
import tempfile
import unittest
from argparse import Namespace
from unittest import mock

TOOLS = os.path.join(os.path.dirname(__file__), "..", "..", "tools")
sys.path.insert(0, TOOLS)
spec = importlib.util.spec_from_file_location("skill_eval_agy", os.path.join(TOOLS, "skill-eval-agy.py"))
E = importlib.util.module_from_spec(spec)
spec.loader.exec_module(E)


class ShadowingPluginTest(unittest.TestCase):
    def test_global_prevue_with_mcp_shadows_the_eval(self):
        listing = [{"name": "prevue", "enabled": True, "path": "/g/prevue", "skills": ["prevue"], "mcpServers": ["cli"]}]
        self.assertEqual(E.shadowing_plugin(listing), "/g/prevue")

    def test_a_disabled_global_prevue_turns_off_the_eval_plugin_of_the_same_name(self):
        listing = [{"name": "prevue", "enabled": False, "path": "/g/prevue", "skills": ["prevue"]}]
        self.assertEqual(E.shadowing_plugin(listing), "/g/prevue")

    def test_other_installs_do_not(self):
        for listing in (
            [],
            [{"name": "prevue", "enabled": True, "path": "/g/prevue", "skills": ["prevue"]}],
            [{"name": "other", "enabled": True, "path": "/g/other", "mcpServers": ["cli"]}],
            [{"name": "prevue", "enabled": True, "path": "/g/prevue", "mcpServers": []}],
        ):
            with self.subTest(listing=listing):
                self.assertIsNone(E.shadowing_plugin(listing))


class IsolationTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.tmp = os.path.realpath(folder.name)
        self.gemini = os.path.join(self.tmp, "eval", "gemini")
        self.app = os.path.join(self.gemini, "antigravity-cli")
        self.user_settings = os.path.join(self.tmp, "user-settings.json")
        paths = mock.patch.multiple(E, GEMINI=self.gemini, USER_SETTINGS=self.user_settings)
        paths.start()
        self.addCleanup(paths.stop)

    def isolate_with(self, settings):
        with open(self.user_settings, "w") as f:
            json.dump(settings, f)
        E.isolate()

    def test_only_the_model_is_taken_from_the_user_settings(self):
        self.isolate_with({"model": "Neon (Medium)", "permissions": {"allow": ["command(x)"]}})
        with open(os.path.join(self.app, "settings.json")) as f:
            self.assertEqual(json.load(f), {"model": "Neon (Medium)"})

    def test_without_a_user_model_agy_picks_its_own(self):
        E.isolate()
        self.assertEqual(os.listdir(self.app), [])
        self.isolate_with({"verbosity": "low"})
        self.assertEqual(os.listdir(self.app), [])

    def test_leftovers_of_the_last_run_are_dropped(self):
        leftover = os.path.join(self.gemini, "config", "plugins", "prevue")
        os.makedirs(leftover)
        E.isolate()
        self.assertFalse(os.path.exists(leftover))

    def test_every_agy_call_gets_the_isolated_folder(self):
        calls = os.path.join(self.tmp, "calls")
        fake = os.path.join(self.tmp, "agy")
        with open(fake, "w") as f:
            f.write('#!/bin/sh\necho "$1" >> %s\n[ "$2" = plugin ] && echo "[]"\n'
                    '[ "$2" = -p ] && echo \'{"structured_output": {"pass": true, "reason": "ok"}}\'\nexit 0\n' % calls)
        os.chmod(fake, 0o755)
        args = Namespace(model=None, effort=None)
        with mock.patch.object(E, "AGY", fake):
            self.assertEqual(E.installed_plugins(), [])
            self.assertTrue(E.judge({"name": "g", "body": "rubric"}, {"events": []}, args)["pass"])
            command = E.agy_cmd("prompt", 1, args)
        flag = "--gemini_dir=" + self.gemini
        with open(calls) as f:
            self.assertEqual(f.read().splitlines(), [flag, flag])
        self.assertEqual(command[:2], [fake, flag])

    def test_questions_are_read_from_the_isolated_conversation_even_inside_an_agy_session(self):
        conversations = os.path.join(self.app, "conversations")
        os.makedirs(conversations)
        payload = json.dumps({"questions": [{"question": "Q?", "options": ["a"]}]}).encode()
        db = sqlite3.connect(os.path.join(conversations, "c1.db"))
        db.execute("create table steps (idx integer, step_payload blob)")
        db.execute("insert into steps values (3, ?)", (b"\x0a" + bytes([len(payload)]) + payload,))
        db.commit()
        db.close()
        with mock.patch.dict(os.environ, {"ANTIGRAVITY_APP_DATA_DIR": self.tmp}):
            self.assertEqual(E.asked("c1", 3), [{"question": "Q?", "options": ["a"]}])

    def test_a_visible_global_prevue_stops_the_eval_before_any_case(self):
        listing = [{"name": "prevue", "enabled": True, "path": "/g/prevue", "mcpServers": ["prevue"]}]
        with mock.patch.object(E, "installed_plugins", return_value=listing), mock.patch.object(E, "run_all") as run_all:
            with self.assertRaisesRegex(SystemExit, "/g/prevue"):
                E.main([])
        run_all.assert_not_called()


def _tool_event(tool_name, parameters, output=""):
    return json.dumps({
        "event": "step_update",
        "step_update": {
            "state": "DONE",
            "step_type": "tool",
            "tool_name": tool_name,
            "tool_info": {"parameters": parameters, "output": output},
        },
    })


class ParseMcpToolTest(unittest.TestCase):
    def test_parses_direct_prevue_mcp_tool_name(self):
        line = _tool_event("mcp_prevue_prevue_show", {"target": "/repo/Screen.kt", "lang": "ko"}, "ok")
        trace = E.parse(line)
        self.assertEqual(trace["events"], [{
            "tool": "Mcp",
            "input": 'prevue_prevue/show {"target": "/repo/Screen.kt", "lang": "ko"}',
            "output": "ok",
        }])

    def test_parses_direct_prevue_mcp_tool_name_with_underscore(self):
        line = _tool_event("mcp_prevue_prevue_preview_help", {"topic": "show"}, "help")
        trace = E.parse(line)
        self.assertEqual(trace["events"], [{
            "tool": "Mcp",
            "input": 'prevue_prevue/preview_help {"topic": "show"}',
            "output": "help",
        }])

    def test_parses_other_direct_mcp_server_tool_name(self):
        line = _tool_event("mcp_other_srv_ping", {"msg": "hi"}, "pong")
        trace = E.parse(line)
        self.assertEqual(trace["events"], [{
            "tool": "Mcp",
            "input": 'other_srv/ping {"msg": "hi"}',
            "output": "pong",
        }])

    def test_ignores_malformed_mcp_prefixed_tool_names(self):
        for name in ("mcp_foo", "mcp_prevue_prevue_", "mcp__bar", "mcp_foo_"):
            with self.subTest(name=name):
                trace = E.parse(_tool_event(name, {"x": 1}, "out"))
                self.assertEqual(trace["events"], [])

    def test_parses_legacy_call_mcp_tool_name(self):
        line = _tool_event(
            "call_mcp_tool",
            {"ServerName": "prevue_prevue", "ToolName": "show", "Arguments": {"target": "/repo/Screen.kt"}},
            "ok",
        )
        trace = E.parse(line)
        self.assertEqual(trace["events"], [{
            "tool": "Mcp",
            "input": 'prevue_prevue/show {"target": "/repo/Screen.kt"}',
            "output": "ok",
        }])


if __name__ == "__main__":
    unittest.main()
