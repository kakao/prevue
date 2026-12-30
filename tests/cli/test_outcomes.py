import csv
import json
import os
from pathlib import Path
import sys
import unittest

from cli_source import SRC
from clients.agent.contract import COMMANDS
from launcher import prevue_result as P

ROOT = Path(__file__).resolve().parents[2]
CONTRACT = ROOT / "src/server/app/src/test/contract"
TABLE = CONTRACT / "outcomes.tsv"


def rows():
    with open(TABLE, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f, delimiter="\t"))


def given(row):
    if row["side"] == "server":
        with open(CONTRACT / (row["input"] + ".json"), encoding="utf-8") as f:
            return json.load(f)["example"]
    with open(ROOT / "tests/cli/outcomes" / (row["input"] + ".json"), encoding="utf-8") as f:
        return json.load(f)


def answer(row):
    if row["side"] == "server":
        return given(row)
    return json.loads(P.envelope(row["command"], int(row["exit"]), json.dumps(given(row))))


class OutcomeTable(unittest.TestCase):
    def test_서버와_실행기의_응답이_선언한_앞머리와_갈래를_지킨다(self):
        declared = json.loads((SRC / "contract/commands.json").read_text(encoding="utf-8"))["answer"]
        seen = {row["side"] for row in rows()}
        self.assertEqual(seen, {"server", "launcher"})
        for row in rows():
            with self.subTest(scenario=row["scenario"]):
                out = answer(row)
                self.assertEqual(list(out)[:3], declared["head"])
                self.assertIn(out["outcome"], declared["outcomes"])
                self.assertEqual([type(out[key]) for key in declared["head"]], [bool, str, int])
                image = declared["image"] if COMMANDS[row["command"]]["draws"] else []
                self.assertEqual([key for key in declared["image"] if key in out], image)

    def test_갈래를_싣는_명령이_선언과_같다(self):
        self.assertEqual(set(P.LOOP), {name for name, spec in COMMANDS.items() if spec["outcome"]})

    def test_그림을_다루는_명령이_선언과_같고_서버_전_응답도_그림_판정을_싣는다(self):
        self.assertEqual(set(P.DRAWS), {name for name, spec in COMMANDS.items() if spec["draws"]})
        for command in P.DRAWS:
            with self.subTest(command):
                for given in ({"ok": False, "error": "x"}, {"ok": False, "exitCode": 3, "error": "x"}):
                    out = P.sealed(command, 3, json.dumps(given))[1]
                    self.assertEqual((out["ok"], out["exitCode"], out["rendered"], out["fresh"]), (False, 3, None, None))
        self.assertNotIn("rendered", P.sealed("doctor", 3, '{"ok":false}')[1])

    def test_서버가_판정한_응답은_다시_판정하지_않는다(self):
        judged = {"ok": False, "outcome": "BoardDone", "exitCode": 1, "rendered": True, "fresh": False}
        self.assertEqual(P.sealed("wait", 1, json.dumps(judged)), ("", judged))
        self.assertEqual(P.exit_code(judged, "200"), 1)
        self.assertEqual([P.exit_code({}, status) for status in ("200", "422")], [0, 1])

    def test_더한_것은_카드_앞에_놓인다(self):
        self.assertEqual(list(P.placed({"ok": True, "cards": []}, viewer="v", started=True)), ["ok", "viewer", "started", "cards"])
        self.assertEqual(list(P.placed({"ok": True}, viewer="v")), ["ok", "viewer"])
        moved = P.placed({"tab": "opened", "closedTab": "/a", "cards": []}, viewer="v", closedTab="/a")
        self.assertEqual(list(moved), ["tab", "viewer", "closedTab", "cards"])

    def test_표의_줄마다_감싼_응답이_판정과_종료_코드를_싣는다(self):
        for row in rows():
            with self.subTest(scenario=row["scenario"]):
                out = answer(row)
                self.assertEqual(out["outcome"], row["outcome"])
                self.assertEqual(out["exitCode"], int(row["exit"]))
                slot = out.get("nextCall")
                expected = None if row["nextCall"] == "-" else row["nextCall"]
                actual = slot and slot["tool"] + ("?" + slot["choose"] if slot.get("choose") else "")
                self.assertEqual(actual, expected)

    def test_서버_줄의_changed_가_표와_같다(self):
        for row in rows():
            if row["side"] != "server" or row["changed"] == "-":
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
