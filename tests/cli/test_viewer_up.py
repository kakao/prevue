"""tools/viewer-up.py — 픽스처 소스가 데몬보다 새로우면 낡았다고 보고, viewer-check 잠금의 주인이 살아 있는지 가린다. 실행: python3 -m unittest discover -s tests/cli"""

import importlib.util
import os
import subprocess
import sys
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location("viewer_up", os.path.join(os.path.dirname(__file__), "..", "..", "tools", "viewer-up.py"))
viewer_up = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(viewer_up)

PORT = 8878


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
        touch(os.path.join(self.home, "daemons", f"daemon-{PORT}.pid"), 2000)

    def stale(self):
        return viewer_up.is_stale(PORT, self.fixture, self.home)

    def test_source_older_than_daemon_is_fresh(self):
        self.assertFalse(self.stale())

    def test_source_newer_than_daemon_is_stale(self):
        touch(os.path.join(self.fixture, "feature/pearl/src/main/kotlin/Growing.kt"), 3000)
        self.assertTrue(self.stale())

    def test_build_and_hidden_dirs_and_outside_src_are_ignored(self):
        touch(os.path.join(self.fixture, "feature/pearl/build/src/X.kt"), 3000)
        touch(os.path.join(self.fixture, ".kotlin/src/Y.kt"), 3000)
        touch(os.path.join(self.fixture, "feature/pearl/build.gradle.kts"), 3000)
        self.assertFalse(self.stale())

    def test_unknown_start_is_not_stale(self):
        os.remove(os.path.join(self.home, "daemons", f"daemon-{PORT}.pid"))
        self.assertFalse(self.stale())


class LockHolderTest(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.locks = d.name

    def write(self, text):
        with open(os.path.join(self.locks, f"daemon-{PORT}.lock"), "w") as f:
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
