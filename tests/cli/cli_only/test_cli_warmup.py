import json
import os
import shutil
import subprocess
import tempfile
import unittest

from legacy import CLI
from test_plan import P

PREVUE = str(CLI)


class NoPython(unittest.TestCase):
    """python3 가 없는 맥(Command Line Tools 없음). bin/prevue 가 python 없이 답해야 한다 — 물을 문장(ask)까지 JSON 으로."""

    def test_python3_가_없으면_설치_동의를_묻는다(self):
        with tempfile.TemporaryDirectory() as t:
            for c in ("sed", "tr", "dirname", "cat", "uname", "readlink", "basename", "head", "grep", "cut", "mkdir"):
                p = shutil.which(c)
                if p:
                    os.symlink(p, os.path.join(t, c))
            p = subprocess.run(["/bin/bash", PREVUE, "doctor", "/x/Screen.kt"], capture_output=True, text=True,
                               env={"HOME": t, "PATH": t}, timeout=30)
            self.assertEqual(p.returncode, 1, p.stdout + p.stderr)
            out = json.loads(p.stdout)
            self.assertEqual(out["missing"], ["python3"])
            self.assertEqual(out["ask"], P.say("python3"))


if __name__ == "__main__":
    unittest.main()
