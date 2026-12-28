import os
import sys
import unittest
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "tools"))
import nfr_bench as N  # noqa: E402


class BenchTests(unittest.TestCase):
    def test_relative_paths_are_resolved_before_sdk_calls(self):
        argv = ["nfr", "--other", "other.kt", "--values", "values.xml", "--skip", "stream,big"]
        with mock.patch.object(sys, "argv", argv), mock.patch.object(N, "Bench") as bench, \
                mock.patch.object(N, "run"), mock.patch.object(N, "report", return_value=True):
            with self.assertRaises(SystemExit) as done:
                N.main()
        self.assertEqual(done.exception.code, 0)
        args = bench.call_args.args[0]
        self.assertEqual(args.other, os.path.abspath("other.kt"))
        self.assertEqual(args.values, os.path.abspath("values.xml"))

    def test_failed_switch_does_not_produce_memory_samples(self):
        bench = N.Bench.__new__(N.Bench)
        bench.a = SimpleNamespace(rounds=1, other="/other.kt")
        bench.request = mock.Mock(return_value=(1, "invalid target", 0))
        bench.get = mock.Mock()
        with self.assertRaisesRegex(SystemExit, "invalid target"):
            bench.memory()
        bench.get.assert_not_called()
