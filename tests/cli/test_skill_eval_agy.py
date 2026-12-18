"""tools/skill-eval-agy.py — 전역 prevue 플러그인의 MCP 서버가 평가를 가리는 경우를 알아채는가. 실행: python3 -m unittest discover -s tests/cli"""

import importlib.util
import json
import os
import sys
import unittest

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
