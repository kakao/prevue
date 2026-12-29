import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from cli_source import REPO, SRC
from clients.mcp import prevue_mcp
from launcher import host


class McpDistribution(unittest.TestCase):
    def bake(self, output):
        subprocess.run([sys.executable, str(REPO / "tools/bake-client.py"), str(output)], check=True)
        self.assertEqual({p.name for p in (output / "bin").iterdir()}, {"prevue-mcp", "prevue-mcp.cmd"})
        self.assertTrue(os.access(output / "bin/prevue-mcp", os.X_OK))
        self.assertFalse((output / "cli").exists())
        self.assertFalse((output / "runtime/clients/cli").exists())
        self.assertFalse(list((output / "skills").rglob("cli.md")))
        return {p.relative_to(output): p.read_bytes() for p in output.rglob("*") if p.is_file()}

    def test_rebaking_an_old_install_matches_a_clean_install(self):
        self.assertFalse([p for p in (SRC / "clients/cli").rglob("*") if p.is_file() and "__pycache__" not in p.parts])
        with tempfile.TemporaryDirectory() as tmp:
            clean = self.bake(Path(tmp) / "fresh")
            old = Path(tmp) / "old"
            for name in ("bin/prevue", "cli/clients/cli/main.py", "cli/clients/cli/next_line.py", "cli/help/index.txt",
                         "runtime/clients/cli/main.py", "skills/codex/prevue/cli.md", "skills/agy/prevue/SKILL.md"):
                path = old / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text("old")
            self.assertEqual(self.bake(old), clean)

    def test_invalid_output_leaves_the_previous_client_untouched(self):
        for invalid in ("runtime", "cli"):
            with self.subTest(invalid=invalid), tempfile.TemporaryDirectory() as tmp:
                old = Path(tmp) / "plugin"
                (old / "bin").mkdir(parents=True)
                (old / "bin/prevue").write_text("old")
                if invalid == "runtime":
                    (old / "runtime").symlink_to(Path(tmp))
                else:
                    (old / "cli").mkdir()
                done = subprocess.run([sys.executable, str(REPO / "tools/bake-client.py"), str(old)], capture_output=True)
                self.assertNotEqual(done.returncode, 0)
                self.assertEqual((old / "bin/prevue").read_text(), "old")
                self.assertFalse((old / "bin/prevue-mcp").exists())

    def test_source_and_baked_entrypoints_offer_the_same_tools_and_help(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "plugin"
            self.bake(output)
            for entry in (SRC / "clients/mcp/bin" / host.MCP_COMMAND, output / "bin" / host.MCP_COMMAND):
                with self.subTest(entry=entry):
                    requests = [
                        {"id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}},
                        {"method": "notifications/initialized"},
                        {"id": 2, "method": "tools/list"},
                        {"id": 3, "method": "tools/call", "params": {"name": "help", "arguments": {"topic": "show"}}},
                        {"id": 4, "method": "tools/call", "params": {"name": "show", "arguments": {"target": "relative.kt"}}},
                    ]
                    data = "".join(json.dumps(dict(request, jsonrpc="2.0")) + "\n" for request in requests)
                    done = subprocess.run([str(entry)], input=data, capture_output=True, text=True, cwd=tmp, timeout=20, check=True)
                    replies = [json.loads(line) for line in done.stdout.splitlines()]
                    results = {reply["id"]: reply["result"] for reply in replies}
                    self.assertEqual(results[1]["protocolVersion"], "2025-06-18")
                    self.assertEqual(results[2]["tools"], prevue_mcp.TOOLS)
                    self.assertEqual(results[3], prevue_mcp.help_text({"topic": "show"}))
                    self.assertTrue(results[4]["isError"])
