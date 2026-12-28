"""next · then 을 응답을 낸 체크아웃의 prevue 로 — 그대로 쳐도 그 체크아웃이 서버를 띄우는가. 실행: PYTHONPATH=tests/cli python3 -m unittest discover -s tests/cli/cli_only
PATH 의 prevue 가 이 bin/prevue 면 지금처럼 "prevue …", 아니면(워크트리 · 다른 판 · PATH 에 없음) 이 bin/prevue 의 경로다.
"""

import os
from pathlib import Path
import shlex
import unittest
from unittest import mock

from legacy import CLI, installed_path, search_path
from clients.cli import next_line
from clients.sdk.commands import redirected
from test_plan import P
import test_cli_lang

SELF = os.path.realpath(CLI)


class Drawn(unittest.TestCase):
    def drawn(self, found, resp):
        with mock.patch.object(next_line.shutil, "which", return_value=found):
            return next_line.drawn(resp)

    def test_PATH_의_prevue_가_남이면_이_바이너리_경로다(self):
        out = self.drawn("/elsewhere/bin/prevue", {"nextCall": P.call("start", classpath="/a.json"), "thenCall": P.call("show", target="/B.kt")})
        self.assertEqual((out["next"], out["then"]), (shlex.quote(SELF) + " start --classpath /a.json", shlex.quote(SELF) + " show /B.kt"))
        self.assertEqual(list(out), ["next", "nextCall", "then", "thenCall"])

    def test_꼬리_설명은_주석으로_붙는다(self):
        self.assertEqual(self.drawn(None, {"nextCall": P.call("warmup", file="/a/B.kt", note="note")})["next"],
                         shlex.quote(SELF) + " warmup /a/B.kt --background   # note")

    def test_지난_준비의_다음_조치도_그린다(self):
        out = self.drawn(SELF, {"lastRun": {"outcome": "NeedsChoice", "nextCall": P.call("warmup", file="/a/B.kt", choose="resourcesFrom", options=[":app", ":wear"])}})
        self.assertEqual(out["lastRun"]["next"], "prevue warmup /a/B.kt --resources-from <:app|:wear> --background")


class WindowsDrawn(unittest.TestCase):
    def test_recovery_invokes_python_directly_with_literal_paths(self):
        target = r"C:\Work & 테스트\O'Brien\%TEMP% $file.kt"
        call = P.call("show", target=target)
        entry = str(Path(next_line.__file__).with_name("main.py").resolve()).replace("'", "''")
        with mock.patch.object(next_line, "os") as platform, mock.patch.object(
            next_line.sys, "executable", r"C:\Python's tools\python.exe"
        ):
            platform.name = "nt"
            out = next_line.drawn({"nextCall": call})
        self.assertEqual(
            out["next"],
            rf"& 'C:\Python''s tools\python.exe' -X utf8 '{entry}' show 'C:\Work & 테스트\O''Brien\%TEMP% $file.kt'",
        )
        self.assertEqual(out["nextCall"], call)


class SetupRefused(unittest.TestCase):
    def test_받은_덤프_인자를_절대경로로_모두_잇는다(self):
        slot = redirected("setup", ["--offline", "--module", ":app", "--project", ".", "--variant", "debug", "--out", "o.json"]).data["nextCall"]
        self.assertEqual(slot["arguments"], {"module": ":app", "project": os.path.abspath("."), "variant": "debug", "out": os.path.abspath("o.json"), "background": True})
        self.assertEqual(next_line.line(slot), "prevue warmup --module :app --project %s --variant debug --out %s --background"
                         % (shlex.quote(os.path.abspath(".")), shlex.quote(os.path.abspath("o.json"))))


class CallerCli(test_cli_lang.CliCase):
    """진짜 bin/prevue 를 PATH 를 고정해 부른다 — 서버는 띄우지 않고 next 의 실행 파일만 본다."""

    def run_on(self, path, *args):
        self.path = path
        return self.run_cli(*args)

    def decoy(self):
        d = os.path.join(self.tmp.name, "installed", "bin")
        os.makedirs(d)
        p = os.path.join(d, "prevue")
        with open(p, "w") as f:
            f.write("#!/bin/sh\nexit 9\n")
        os.chmod(p, 0o755)
        return d

    def program(self, command):
        return shlex.split(command.partition("   #")[0])[0]

    def test_다른_prevue_가_PATH_에_있으면_next_는_이_체크아웃의_것이다(self):
        out, _ = self.run_on(search_path(self.decoy()), "doctor", self.file)
        self.assertEqual(self.program(out["next"]), SELF, out)

    def test_PATH_에_prevue_가_없어도_이_체크아웃의_것이다(self):
        out, _ = self.run_on(search_path(), "doctor", self.file)
        self.assertEqual(self.program(out["next"]), SELF, out)

    def test_PATH_의_prevue_로_부르면_지금과_같다(self):
        out, _ = self.run_on(installed_path(), "doctor", self.file)
        commands = [out[k] for k in ("next", "then") if k in out]     # 툴체인이 없으면 next 가 setup, then 이 warmup 이다
        self.assertTrue(commands, out)
        for command in commands:
            self.assertTrue(command.startswith("prevue "), out)

    def test_show_가_되읽은_warmup_도_이_체크아웃의_것이고_background_는_한_번이다(self):
        out, code = self.run_on(search_path(self.decoy()), "show", self.file)
        self.assertEqual(code, 3, out)
        warmups = [out[k] for k in ("next", "then") if " warmup " in out.get(k, "")]
        self.assertTrue(warmups, out)
        for command in warmups:
            self.assertEqual(self.program(command), SELF, command)
            self.assertEqual(shlex.split(command).count("--background"), 1, command)

    def test_셸이_지은_next_도_이_체크아웃의_것이다(self):
        out, _ = self.run_on(search_path(self.decoy()), "setup", self.file)
        self.assertEqual(shlex.split(out["next"]), [SELF, "warmup", self.file, "--background"])


if __name__ == "__main__":
    unittest.main()
