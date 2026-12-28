import os
import secrets
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

import cli_source
from launcher import auth


class Sessions(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.directory = Path(tmp.name) / "servers"

    def publish(self, port):
        folder = auth.session(self.directory, port, "project")
        auth.write(folder.parent / str(port), folder.name)
        return folder

    def test_only_matching_restart_can_inherit_once(self):
        folder = self.publish(9601)
        self.assertEqual(folder.stat().st_mode & 0o777, 0o700)
        for key in ("cli", "viewer"):
            self.assertEqual((folder / key).stat().st_mode & 0o777, 0o600)
        self.assertNotEqual((folder / "cli").read_text(), (folder / "viewer").read_text())
        self.assertNotEqual(folder, auth.session(self.directory, 9601, "project"))
        auth.write(folder / "restart", "restart")
        self.assertNotEqual(folder, auth.session(self.directory, 9601, "another"))
        self.assertEqual(folder, auth.session(self.directory, 9601, "project"))
        self.assertNotEqual(folder, auth.session(self.directory, 9601, "project"))
        (folder / "cli").chmod(0o644)
        with self.assertRaises(PermissionError):
            auth.secret(folder / "cli")

    def test_stale_sessions_are_removed_but_respawn_has_grace_period(self):
        first, second = self.publish(9601), self.publish(9602)
        auth.write(first / "respawn", "respawn")
        auth.write(second / "restart", "restart")
        os.utime(second / "restart", (0, 0))
        with patch.object(os, "kill", side_effect=ProcessLookupError):
            self.publish(9603)
        self.assertTrue(first.is_dir())
        self.assertFalse(second.exists())

    def test_port_takeover_cannot_obtain_request_even_with_a_previous_handshake(self):
        seen = []

        class Listener(BaseHTTPRequestHandler):
            def log_message(self, *_):
                pass

            def do_GET(self):
                seen.append((self.path, self.headers.get("X-Prevue-Proof")))
                challenge = secrets.token_hex(32)
                nonce = self.headers["X-Prevue-Challenge"]
                proof = auth.sign(key, f"hello\n{port}\n{nonce if len(seen) == 1 else 'stale'}\n{challenge}")
                self.send_response(200)
                self.send_header("Content-Length", "129")
                self.send_header("Connection", "close" if len(seen) == 1 else "keep-alive")
                self.end_headers()
                self.wfile.write(f"{challenge}:{proof}".encode())

        listener = ThreadingHTTPServer(("127.0.0.1", 0), Listener)
        self.addCleanup(listener.server_close)
        port = listener.server_port
        self.assertEqual(auth.request(self.directory, port, "/identity", 1)[2], 22)
        key = (self.publish(port) / "cli").read_text()
        threading.Thread(target=listener.serve_forever, daemon=True).start()
        self.addCleanup(listener.shutdown)
        for _ in range(2):
            self.assertEqual(auth.request(self.directory, port, "/identity", 1)[2], 22)
        self.assertEqual(seen, [("/server", None)] * 2)
