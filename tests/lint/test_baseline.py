"""시계 · sleep 갈래의 기준선 판정 — 기준선 안은 놓아주고, 새 위반과 줄어든 기준선은 잡는다."""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "lint"))
import lint  # noqa: E402

LIVE = "plugin/daemon/application/src/main/kotlin/prevue/application/service/Live.kt"
TEST = "plugin/daemon/daemon/src/test/kotlin/prevue/daemon/ServerTest.kt"
CLOCK, SLEEP = "clock/direct-read", "test/sleep"


def found(path, rule, *lines):
    return [lint.Finding(path, n, rule, "x") for n in lines]


def judged(findings, baseline_text):
    return sorted((f.path, f.line, f.rule) for f in lint.apply_baseline(findings, lint.read_baseline(baseline_text)))


class Baseline(unittest.TestCase):
    def test_기준선과_같으면_놓아준다(self):
        text = "# 머리\n\n%s  %s  2\n%s  %s  1\n" % (LIVE, CLOCK, TEST, SLEEP)
        self.assertEqual([], judged(found(LIVE, CLOCK, 3, 9) + found(TEST, SLEEP, 4), text))

    def test_새_위반은_그_파일의_위반_줄을_모두_낸다(self):
        text = "%s  %s  2\n" % (LIVE, CLOCK)
        self.assertEqual([(LIVE, 3, CLOCK), (LIVE, 5, CLOCK), (LIVE, 9, CLOCK)], judged(found(LIVE, CLOCK, 3, 5, 9), text))
        self.assertEqual([(TEST, 7, SLEEP)], judged(found(TEST, SLEEP, 7), ""))

    def test_줄어든_기준선은_기준선_줄을_낸다(self):
        text = "# 머리\n%s  %s  2\n%s  %s  1\n" % (LIVE, CLOCK, TEST, SLEEP)
        self.assertEqual([(lint.BASELINE, 2, CLOCK), (lint.BASELINE, 3, SLEEP)], judged(found(LIVE, CLOCK, 3), text))

    def test_다른_규칙은_기준선을_타지_않는다(self):
        other = found(LIVE, "layer/application", 1)
        self.assertEqual([(LIVE, 1, "layer/application")], judged(other, ""))

    def test_못_읽는_기준선은_검사를_못_한_것이다(self):
        for bad in ("%s  %s\n" % (LIVE, CLOCK), "%s  layer/application  1\n" % LIVE, "%s  %s  0\n" % (LIVE, CLOCK),
                    "%s  %s  1\n%s  %s  2\n" % (LIVE, CLOCK, LIVE, CLOCK)):
            with self.assertRaises(lint.Unrunnable):
                lint.read_baseline(bad)

    def test_저장소의_기준선을_읽는다(self):
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", lint.BASELINE), encoding="utf-8") as f:
            rules = {rule for _, rule in lint.read_baseline(f.read())}
        self.assertEqual({CLOCK, SLEEP}, rules)


if __name__ == "__main__":
    unittest.main()
