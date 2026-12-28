import unittest

import cli_source
from clients.mcp.prevue_mcp import command
from clients.sdk.contract import Refusal


class IdleTest(unittest.TestCase):
    def test_minutes(self):
        for idle in ("0", "5", "5m"):
            given, _ = command("start", {"classpath": "/dump.json", "idle": idle})
            self.assertEqual(given["idle"], idle)
        for idle in ("5h", "1.5", "-1", "", 5, None):
            with self.subTest(idle=idle), self.assertRaises(Refusal):
                command("start", {"classpath": "/dump.json", "idle": idle})
