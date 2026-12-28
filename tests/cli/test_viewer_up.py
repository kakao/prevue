"""tools/viewer-up.py — 픽스처 소스가 서버보다 새로우면 낡았다고 보고, viewer-check 잠금의 주인이 살아 있는지 가린다. 실행: python3 -m unittest discover -s tests/cli"""

import importlib.util
import os
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../../tools"))
SPEC = importlib.util.spec_from_file_location("viewer_up", os.path.join(os.path.dirname(__file__), "..", "..", "tools", "viewer-up.py"))
viewer_up = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(viewer_up)

PORT = 8878


class StartTest(unittest.TestCase):
    def test_starts_from_doctor_classpaths_when_next_is_show(self):
        board = viewer_up.BOARD
        viewer = f"http://127.0.0.1:{PORT}/"
        cold = {
            "missing": ["server"],
            "classpath": "/tmp/feature pearl.json",
            "resourcesClasspath": "/tmp/app resources.json",
            "nextCall": {"tool": "show", "arguments": {"target": board}},
        }
        with patch.object(viewer_up, "prevue", side_effect=[
            (0, {}, ""),
            (1, cold, ""),
            (0, {}, ""),
            (0, {"missing": [], "viewer": viewer}, ""),
        ]) as prevue, patch("builtins.print") as output:
            viewer_up.main()

        self.assertEqual(prevue.call_args_list[2].args, ("start",))
        self.assertEqual(prevue.call_args_list[2].kwargs, dict(classpath=cold["classpath"], resourcesFrom=cold["resourcesClasspath"],
                                                               show=board, noWatch=True, noOpen=True))
        output.assert_called_with(viewer)


def touch(path, mtime):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "a").close()
    os.utime(path, (mtime, mtime))


class StaleTest(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.fixture = os.path.join(d.name, "pearl")
        self.home = os.path.join(d.name, "home")
        self.source = os.path.join(self.fixture, "feature/pearl/src/main/kotlin/A.kt")
        touch(self.source, 1000)
        touch(os.path.join(self.home, "servers", f"server-{PORT}.pid"), 2000)

    def stale(self):
        return viewer_up.is_stale(PORT, self.fixture, self.home)

    def test_source_older_than_server_is_fresh(self):
        self.assertFalse(self.stale())

    def test_source_newer_than_server_is_stale(self):
        touch(os.path.join(self.fixture, "feature/pearl/src/main/kotlin/Growing.kt"), 3000)
        self.assertTrue(self.stale())

    def test_build_and_hidden_dirs_and_outside_src_are_ignored(self):
        touch(os.path.join(self.fixture, "feature/pearl/build/src/X.kt"), 3000)
        touch(os.path.join(self.fixture, ".kotlin/src/Y.kt"), 3000)
        touch(os.path.join(self.fixture, "feature/pearl/build.gradle.kts"), 3000)
        self.assertFalse(self.stale())

    def test_unknown_start_is_not_stale(self):
        os.remove(os.path.join(self.home, "servers", f"server-{PORT}.pid"))
        self.assertFalse(self.stale())


class LockHolderTest(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.locks = d.name

    def write(self, text):
        with open(os.path.join(self.locks, f"server-{PORT}.lock"), "w") as f:
            f.write(text)

    def test_no_lock(self):
        self.assertIsNone(viewer_up.lock_holder(PORT, self.locks))

    def test_live_holder(self):
        self.write(f"{os.getpid()}\n")
        self.assertEqual(viewer_up.lock_holder(PORT, self.locks), os.getpid())

    def test_dead_holder(self):
        child = subprocess.Popen([sys.executable, "-c", "pass"])
        child.wait()
        self.write(f"{child.pid}\n")
        self.assertIsNone(viewer_up.lock_holder(PORT, self.locks))


if __name__ == "__main__":
    unittest.main()
