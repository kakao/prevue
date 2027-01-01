import base64
from http.server import ThreadingHTTPServer
import json
import os
from pathlib import Path
import select
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest

from cli_source import REPO, SRC, sdk_argv
from test_golden import ContractServer
from auth_server import register
from skill_eval_common import png
from mcp import prevue_mcp


class McpDistribution(unittest.TestCase):
    def bake(self, output):
        subprocess.run([sys.executable, str(REPO / "tools/bake-client.py"), str(output)], check=True)
        self.assertEqual({p.name for p in (output / "bin").iterdir()}, {"prevue-mcp", "prevue-mcp.cmd"})
        self.assertEqual({p.name for p in (output / "runtime/contract").iterdir()}, {"commands.json"})
        self.assertTrue(os.access(output / "bin/prevue-mcp", os.X_OK))
        self.assertFalse((output / "cli").exists())
        for pattern in ("*.py", "*.pyc", "*.ts", "node_modules"):
            self.assertFalse(list(output.rglob(pattern)))
        self.assertTrue((output / "runtime/launcher/worker.js").is_file())
        for folder in ("cli", "mcp", "sdk"):
            self.assertFalse((output / "runtime/clients" / folder).exists())
        self.assertFalse(list((output / "skills").rglob("cli.md")))
        return {p.relative_to(output): p.read_bytes() for p in output.rglob("*") if p.is_file()}

    def test_rebaking_an_old_install_matches_a_clean_install(self):
        self.assertFalse([p for p in (SRC / "clients/cli").rglob("*") if p.is_file() and "__pycache__" not in p.parts])
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        folder = Path(tmp.name)
        picture = folder / "card.png"
        png(picture, 16, 16)
        response = {"ok": True, "outcome": "Done", "exitCode": 0, "rendered": True, "fresh": True, "image": str(picture)}

        class Cards(ContractServer):
            replies = {"/card": (200, response)}
            bodies = []

        server = ThreadingHTTPServer(("127.0.0.1", 0), Cards)
        self.addCleanup(server.server_close)
        register(server, folder / "servers")
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)
        arguments = {"project": str(folder), "index": 0}
        env = dict(os.environ, HOME=str(folder), PREVUE_HOME=str(folder), PREVUE_PORT=str(server.server_port))
        binaries = folder / "only node"
        binaries.mkdir()
        (binaries / "node").symlink_to(shutil.which("node"))
        env.update(PATH=str(binaries), HOMEBREW_PREFIX=str(folder / "unused-prefix"))
        fresh = folder / "fresh install"
        clean = self.bake(fresh)
        old = folder / "old"
        for name in ("bin/prevue", "cli/clients/cli/main.py", "cli/clients/cli/next_line.py", "cli/help/index.txt",
                     "runtime/launcher/worker.py", "runtime/mcp/prevue_mcp.py", "runtime/clients/agent/commands.py",
                     "runtime/contract/viewer.json", "runtime/clients/mcp/prevue_mcp.py", "runtime/clients/sdk/commands.py",
                     "runtime/clients/cli/main.py", "skills/codex/prevue/cli.md", "skills/agy/prevue/SKILL.md"):
            path = old / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("old")
        self.assertEqual(self.bake(old), clean)
        for entry in (SRC / "mcp/bin/prevue-mcp", fresh / "bin/prevue-mcp", old / "bin/prevue-mcp"):
            with self.subTest(entry=entry):
                self.check_entrypoint(entry, folder, env, arguments, response, picture)

        runtime = old / "runtime"
        (runtime / "mcp").rename(folder / "unused")
        direct = subprocess.run(sdk_argv("card", arguments, tree=runtime), cwd=folder, env=env,
                                capture_output=True, text=True, timeout=20, check=True)
        self.assertEqual(json.loads(direct.stdout), response)

    def check_entrypoint(self, entry, folder, env, arguments, response, picture):
        requests = [
            {"id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}},
            {"method": "notifications/initialized"},
            {"id": 2, "method": "tools/list"},
            {"id": 3, "method": "tools/call", "params": {"name": "help", "arguments": {"topic": "show"}}},
            {"id": 4, "method": "tools/call", "params": {"name": "show", "arguments": {"target": "relative.kt"}}},
            {"id": 5, "method": "tools/call", "params": {"name": "card", "arguments": arguments}},
            {"id": 6, "method": "tools/call", "params": {"name": "status", "arguments": {"project": "relative/path"}}},
        ]
        with subprocess.Popen([str(entry)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, cwd=folder, env=env) as child:
            results = {}
            for request in requests:
                print(json.dumps(dict(request, jsonrpc="2.0")), file=child.stdin, flush=True)
                if "id" in request:
                    if not select.select([child.stdout], [], [], 20)[0]:
                        child.kill()
                        self.fail(f"No reply to {request}")
                    reply = json.loads(child.stdout.readline())
                    results[reply["id"]] = reply["result"]
            child.stdin.close()
            self.assertEqual(child.wait(timeout=20), 0)
        self.assertEqual(results[1]["protocolVersion"], "2025-06-18")
        self.assertEqual(results[2]["tools"], prevue_mcp.TOOLS)
        schema = next(tool["inputSchema"] for tool in prevue_mcp.TOOLS if tool["name"] == "show")
        body = (SRC / "mcp/help/show.txt").read_text()
        expected = "show inputSchema: " + json.dumps(schema, ensure_ascii=False, separators=(",", ":")) + "\n\n" + body
        self.assertEqual(results[3], prevue_mcp.text_result(expected))
        self.assertTrue(results[4]["isError"])
        self.assertTrue(results[6]["isError"])
        self.assertIn("project must be an absolute path", results[6]["content"][0]["text"])
        self.assertFalse(results[5]["isError"])
        text, image = results[5]["content"]
        self.assertEqual(json.loads(text["text"]), response)
        self.assertEqual(image, {"type": "image", "mimeType": "image/png",
                                 "data": base64.b64encode(picture.read_bytes()).decode("ascii")})

    @unittest.skipUnless(os.name == "nt", "Windows command entrypoints")
    def test_windows_source_and_baked_commands(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "built client"
            self.bake(output)
            requests = [
                {"id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}},
                {"method": "notifications/initialized"},
                {"id": 2, "method": "tools/list"},
                {"id": 3, "method": "tools/call", "params": {"name": "help", "arguments": {"topic": "stop"}}},
                {"id": 4, "method": "tools/call", "params": {"name": "show", "arguments": {"target": "relative.kt"}}},
            ]
            data = "".join(json.dumps(dict(request, jsonrpc="2.0")) + "\n" for request in requests)
            for entry in (SRC / "mcp/bin/prevue-mcp.cmd", output / "bin/prevue-mcp.cmd"):
                with self.subTest(entry=entry):
                    done = subprocess.run([str(entry)], input=data, capture_output=True, encoding="utf-8",
                                          cwd=tmp, timeout=20, check=True)
                    replies = [json.loads(line) for line in done.stdout.splitlines()]
                    results = {reply["id"]: reply["result"] for reply in replies}
                    self.assertEqual(results[1]["protocolVersion"], "2025-06-18")
                    self.assertEqual(results[1]["serverInfo"]["version"], (REPO / "plugin/VERSION").read_text().strip())
                    self.assertEqual(results[2]["tools"], prevue_mcp.TOOLS)
                    self.assertIn("failedPreparing", results[3]["content"][0]["text"])
                    self.assertTrue(results[4]["isError"])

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
