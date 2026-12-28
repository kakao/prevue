import json
import os
from pathlib import Path

from test_cli_lang import CliCase


class SetupCli(CliCase):
    def test_setup_에_덤프_인자가_오면_warmup_호출을_싣는다(self):
        out, code = self.run_cli("setup", self.file, "--module", ":app")
        golden = Path(__file__).parent / "setup-refused.json"
        normalized = json.loads(json.dumps(out).replace(self.r.root, "<tmp>/<case>/repo"))
        self.assertEqual({"exit": code, "stdout": normalized}, json.loads(golden.read_text()))
        self.assertEqual(out["nextCall"], {"tool": "warmup", "arguments": {"file": os.path.abspath(self.file), "module": ":app", "background": True}})
