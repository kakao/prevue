"""tools/skill-eval-agy.py — 전역 prevue 플러그인의 MCP 서버가 평가를 가리는 경우를 알아채는가. 실행: python3 -m unittest discover -s tests/cli"""

import importlib.util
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


if __name__ == "__main__":
    unittest.main()
