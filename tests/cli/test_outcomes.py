import csv
import json
import os
from pathlib import Path
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "plugin", "cli"))
import prevue_envelope as P

ROOT = Path(__file__).resolve().parents[2]
CONTRACT = ROOT / "plugin/daemon/daemon/src/test/contract"
TABLE = CONTRACT / "outcomes.tsv"


def rows():
    with open(TABLE, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f, delimiter="\t"))


def given(row):
    if row["side"] == "daemon":
        with open(CONTRACT / (row["input"] + ".json"), encoding="utf-8") as f:
            return json.load(f)["example"]
    with open(ROOT / "tests/cli/outcomes" / (row["input"] + ".json"), encoding="utf-8") as f:
        return json.load(f)


class OutcomeTable(unittest.TestCase):
    def test_표의_줄마다_감싼_응답이_판정과_종료_코드를_싣는다(self):
        for row in rows():
            with self.subTest(scenario=row["scenario"]):
                out = json.loads(P.envelope(row["command"], int(row["exit"]), json.dumps(given(row))))
                self.assertEqual(out["outcome"], row["outcome"])
                self.assertEqual(out["exitCode"], int(row["exit"]))
                self.assertEqual(list(out)[:3], ["ok", "outcome", "exitCode"])
                slot = out.get("nextCall")
                expected = None if row["nextCall"] == "-" else row["nextCall"]
                actual = slot and slot["tool"] + ("?" + slot["choose"] if slot.get("choose") else "")
                self.assertEqual(actual, expected)

    def test_데몬_줄의_changed_가_표와_같다(self):
        for row in rows():
            if row["side"] != "daemon" or row["changed"] == "-":
                continue
            with self.subTest(scenario=row["scenario"]):
                d = given(row)
                cards = d.get("cards")
                seen = [c["changed"] for c in cards] if cards else [d["changed"]]
                self.assertEqual(seen, [v == "true" for v in row["changed"].split(",")])

    def test_루프_명령이_아니면_판정_없이_종료_코드만_싣는다(self):
        out = json.loads(P.envelope("status", 0, '{"ok":true,"module":":app"}'))
        self.assertEqual(out, {"ok": True, "exitCode": 0, "module": ":app"})

    def test_JSON_이_아닌_출력은_그대로다(self):
        self.assertEqual(P.envelope("log", 0, "line one\nline two\n"), "line one\nline two\n")


if __name__ == "__main__":
    unittest.main()
