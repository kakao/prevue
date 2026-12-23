import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "lint"))
import node_version  # noqa: E402


class NodeVersion(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = tmp.name

    def node(self, name, body):
        folder = os.path.join(self.tmp, name)
        os.makedirs(folder)
        node = os.path.join(folder, "node")
        with open(node, "w") as f:
            f.write("#!/bin/sh\n%s\n" % body)
        os.chmod(node, 0o755)
        return folder

    def problem(self, *folders, command=()):
        return node_version.problem("26.13.0", os.pathsep.join(folders), command)

    def test_큰_판이_같으면_작은_판이_달라도_지나간다(self):
        for name, found in (("same", "v26.13.0"), ("newer", "v26.15.1"), ("older", "v26.0.0")):
            with self.subTest(found=found):
                self.assertIsNone(self.problem(self.node(name, "echo " + found)))

    def test_다르면_지금_판과_필요한_판과_설치를_말한다(self):
        why = self.problem(self.node("old", "echo v20.9.0"))
        for part in ("20.9.0", "26.x", "26.13.0", "깔고"):
            self.assertIn(part, why)

    def test_앞자리만_비슷한_판은_다른_판이다(self):
        self.assertIsNotNone(self.problem(self.node("two", "echo v2.6.13")))
        self.assertIsNotNone(self.problem(self.node("long", "echo v260.0.0")))

    def test_PATH_뒤쪽에_맞는_판이_있으면_그대로_돌릴_명령을_준다(self):
        old, new = self.node("old", "echo v20.9.0"), self.node("new one", "echo v26.15.1")
        why = self.problem(old, new, command=("sh", "-c", "node --version"))
        command = why.split("다시 돌린다: ", 1)[1]
        result = subprocess.run(["sh", "-c", command], env={"PATH": os.pathsep.join([old, "/usr/bin", "/bin"])}, text=True, capture_output=True)
        self.assertEqual(result.stdout.strip(), "v26.15.1", result.stderr)

    def test_명령을_모르면_앞에_붙일_PATH_만_준다(self):
        old, new = self.node("old", "echo v20.9.0"), self.node("new", "echo v26.13.0")
        self.assertTrue(self.problem(old, new).endswith('PATH=%s:"$PATH"' % new))

    def test_node_가_없거나_판을_말하지_못하면_멈춘다(self):
        self.assertIn("PATH 에 없다", self.problem(self.tmp))
        self.assertIn("말하지 못한다", self.problem(self.node("broken", "exit 1")))

    def test_이_저장소의_고정값을_읽는다(self):
        self.assertRegex(node_version.pinned(), r"^\d+\.\d+\.\d+$")


if __name__ == "__main__":
    unittest.main()
