import os
from pathlib import Path
import tempfile
import unittest

from cli_source import SRC as _SRC
from launcher.call import Call
from launcher.lifecycle import Launcher

AOT_TAIL = """Temporary AOTConfiguration recorded: /h/aot/1.aot.tmp.config
Launching child process /jdk/bin/java to assemble AOT cache /h/aot/1.aot.tmp using configuration /h/aot/1.aot.tmp.config
Picked up JAVA_TOOL_OPTIONS: -Xmx2g
Reading AOTConfiguration /h/aot/1.aot.tmp.config and writing AOTCache /h/aot/1.aot.tmp
[0.5s][warning][aot] Skipping a/B: Failed verification
[0.03s][error  ][aot] Unable to map shared spaces
[1.0s][info   ][cds] x
AOTCache creation is complete: /h/aot/1.aot.tmp 204144640 bytes
Removed temporary AOT configuration file /h/aot/1.aot.tmp.config
"""


class LogWhy(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.launcher = Launcher(Call("/"))
        self.launcher.seats.directory = Path(self.tmp.name)
        self.log = self.launcher.log_path("1")
        self.pid = Path(self.tmp.name) / "server-1.pid"

    def why(self, log):
        self.log.write_text(log, encoding="utf-8")
        return self.launcher.reason("1")

    def booting(self, log):
        self.log.write_text(log, encoding="utf-8")
        return self.launcher.still_booting("1")

    def test_AOT_마무리_줄만_남으면_이유로_내지_않는다(self):
        self.assertEqual(self.why("[prevue 1:00:00] 부트스트랩\n" + AOT_TAIL), "[prevue 1:00:00] 부트스트랩")
        self.assertEqual(self.why(AOT_TAIL), "")

    def test_실패_줄이_있으면_AOT_줄_앞이어도_그것이_이유다(self):
        log = "[prevue 1:00:00] 서버 실패: boom\n" + AOT_TAIL
        self.assertEqual(self.why(log), "[prevue 1:00:00] 서버 실패: boom")

    def test_살아_있고_실패_줄이_없으면_뜨는_중이다(self):
        Path(self.pid).write_text(str(os.getpid()))
        self.assertTrue(self.booting(AOT_TAIL))

    def test_실패_줄이_있거나_죽었으면_뜨는_중이_아니다(self):
        Path(self.pid).write_text(str(os.getpid()))
        self.assertFalse(self.booting("[prevue 1:00:00] 서버 실패: x\n"))
        Path(self.pid).write_text("999999")
        self.assertFalse(self.booting(AOT_TAIL))


if __name__ == "__main__":
    unittest.main()
