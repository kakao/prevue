import json
import os
import subprocess
import secrets
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

import cli_source
from launcher import auth, prevue_prepare


class Sessions(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.directory = Path(tmp.name) / "servers"

    def publish(self, port):
        folder = auth.session(self.directory, port, "project")
        auth.write(folder.parent / str(port), folder.name)
        return folder

    @unittest.skipUnless(os.name == "nt", "Windows file sharing")
    def test_replacing_a_session_keeps_the_open_reader_on_the_previous_record(self):
        from launcher import windows_permissions

        path = auth.private(self.directory) / "세션 기록"
        auth.write(path, "previous")
        with windows_permissions.open_shared_file(path) as reader:
            auth.write(path, "current")
            self.assertEqual("previous", reader.read())
            self.assertEqual("current", auth.read_private_file(path))

    @unittest.skipUnless(os.name == "nt", "Windows file sharing")
    def test_preparation_reads_published_server_info_before_rename_handle_closes(self):
        from launcher import windows_permissions as permissions
        from launcher.call import Call
        from unittest.mock import Mock

        def publish(argv, **options):
            path = Path(argv[-1]) / "server.json"
            auth.write(path, json.dumps({"port": 18999}))
            handle = permissions.create_file(str(path), permissions.DELETE_ACCESS, permissions.SHARE_ALL, None, 3, 0x80, None)
            self.assertNotEqual(handle, permissions.PVOID(-1).value)
            self.addCleanup(permissions.close_handle, handle)
            return Mock(poll=lambda: None)

        with patch.dict(os.environ, PREVUE_HOME=str(self.directory.parent)), \
                patch.object(subprocess, "Popen", publish), \
                patch.object(prevue_prepare, "open_browser", side_effect=RuntimeError("browser unavailable")):
            result, _ = prevue_prepare.run("start", "18999", {}, Call(str(self.directory.parent)))
        self.assertTrue(result["viewer"].startswith("http://127.0.0.1:18999/?"), result)
        self.assertEqual(result["error"], "browser unavailable")

    @unittest.skipUnless(os.name == "nt", "Windows file sharing")
    def test_denied_replacement_preserves_the_record_and_removes_the_temporary_file(self):
        path = auth.private(self.directory) / "server.pid"
        auth.write(path, "123 456")
        with path.open("rb") as reader:
            with self.assertRaises(PermissionError):
                auth.write(path, "789 012")
            self.assertEqual(b"123 456", reader.read())
        self.assertEqual("123 456", auth.read_private_file(path))
        self.assertEqual([path], list(self.directory.iterdir()))

    @unittest.skipUnless(os.name == "nt", "Windows file sharing")
    def test_restart_inherits_credentials_during_another_session_owner_scan(self):
        from launcher import windows_permissions

        folder = self.publish(9601)
        auth.write(folder / "restart", "restart")
        viewer = auth.secret(folder / "viewer")
        open_shared = windows_permissions.open_shared_file
        inherited = []

        def scan(path):
            reader = open_shared(path)
            if path == folder / "owner":
                with patch.object(windows_permissions, "open_shared_file", open_shared):
                    inherited.append(auth.session(self.directory, 9601, "project"))
            return reader

        with patch.object(windows_permissions, "open_shared_file", scan):
            self.publish(9602)
        self.assertEqual([folder], inherited)
        self.assertEqual(viewer, auth.secret(inherited[0] / "viewer"))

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

    def test_stop_during_warmup_revokes_pending_viewer(self):
        listener = ThreadingHTTPServer(("127.0.0.1", 0), BaseHTTPRequestHandler)
        port = listener.server_port
        listener.server_close()
        folder = self.publish(port)
        auth.write(folder / "target", json.dumps(["checkout", "app", "", "repo"]))
        auth.write(folder / "restart", "restart")
        result = subprocess.run(cli_source.sdk_argv("stop", {}, port=port),
                                env=dict(os.environ, PREVUE_HOME=str(self.directory.parent)),
                                capture_output=True, text=True)
        self.assertEqual(0, result.returncode, result.stdout)
        self.assertFalse(folder.exists())

    def test_preparation_checks_parent_and_ignores_group_writable_umask(self):
        parent = self.directory.parent / "preparations"
        mask = os.umask(0o002)
        try:
            folder = auth.private(auth.trusted(parent) / "request-test")
            prevue_prepare.checked(folder)
        finally:
            os.umask(mask)
        self.assertEqual(0o700, parent.stat().st_mode & 0o777)
        parent.chmod(0o770)
        with self.assertRaises(PermissionError):
            prevue_prepare.checked(folder)

    def test_sandbox_denial_is_not_an_authentication_failure(self):
        self.publish(9601)
        with patch.object(auth.HTTPConnection, "connect", side_effect=PermissionError):
            self.assertEqual(("", "000", 28), auth.request(self.directory, 9601, "/status", 1))

    def test_stale_sessions_are_removed_but_respawn_has_grace_period(self):
        first, second = self.publish(9601), self.publish(9602)
        auth.write(first / "respawn", "respawn")
        auth.write(second / "restart", "restart")
        os.utime(second / "restart", (0, 0))
        with patch.object(auth.host.processes, "signal0", return_value="esrch"):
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
