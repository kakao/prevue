"""next · then 을 응답을 낸 체크아웃의 prevue 로 — 그대로 쳐도 그 체크아웃이 서버를 띄우는가. 실행: python3 -m unittest discover -s tests/cli
PATH 의 prevue 가 이 bin/prevue 면 지금처럼 "prevue …", 아니면(워크트리 · 다른 판 · PATH 에 없음) 이 bin/prevue 의 경로다.
"""

import json
import os
from pathlib import Path
import shlex
import subprocess
import sys
import unittest
from unittest import mock

from cli_source import CLI, SRC
from clients.sdk.client import redirected
from test_plan import P, installed_path, search_path
import test_lang

ROOT = Path(__file__).resolve().parents[2] / "plugin"
SELF = os.path.realpath(CLI)


class Runnable(unittest.TestCase):
    def runnable(self, found, resp):
        with mock.patch.object(P.shutil, "which", return_value=found), mock.patch.dict(os.environ, {}, clear=True):
            return P.runnable(resp)

    def test_PATH_의_prevue_가_남이면_이_바이너리_경로다(self):
        out = self.runnable("/elsewhere/bin/prevue", {"nextCall": P.call("start", classpath="/a.json"), "thenCall": P.call("show", target="/B.kt")})
        self.assertEqual((out["next"], out["then"]), (shlex.quote(SELF) + " start --classpath /a.json", shlex.quote(SELF) + " show /B.kt"))

    def test_두_번_거쳐도_한_번만_바뀐다(self):
        once = self.runnable(None, {"nextCall": P.call("warmup", file="/a/B.kt", note="note")})
        self.assertEqual(self.runnable(None, json.loads(json.dumps(once))), once)
        self.assertEqual(once["next"], shlex.quote(SELF) + " warmup /a/B.kt --background   # note")



class SetupRefused(unittest.TestCase):
    def test_받은_덤프_인자를_절대경로로_모두_잇는다(self):
        slot = json.loads(redirected("setup", ["--offline", "--module", ":app", "--project", ".", "--variant", "debug", "--out", "o.json"]).text)["nextCall"]
        self.assertEqual(slot["arguments"], {"module": ":app", "project": os.path.abspath("."), "variant": "debug", "out": os.path.abspath("o.json"), "background": True})
        self.assertEqual(P.shell(slot), "prevue warmup --module :app --project %s --variant debug --out %s --background"
                         % (shlex.quote(os.path.abspath(".")), shlex.quote(os.path.abspath("o.json"))))

    def test_불리언_show_는_파일이_아니라_project_를_남긴다(self):
        slot = P.addressed(P.call("warmup", module=":app", show=True), "/r")
        self.assertEqual(slot["arguments"]["project"], "/r")


class Reread(unittest.TestCase):
    def test_낡은_서버의_warmup_은_plan_이_준_리소스_제공자를_지킨다(self):
        f = "/r/app/src/main/kotlin/A.kt"
        plan = {"ok": True, "module": ":app", "toolchain": True, "classpath": "/x.json",
                "nextCall": {"tool": "warmup", "arguments": {"file": f, "resourcesFrom": ":wear"}}}
        status = {"module": ":app", "stale": {"resources": ["strings.xml"]}}
        env = {k: v for k, v in os.environ.items() if not k.startswith("CODEX")}
        env.update(PATH=search_path(), PREVUE_LANG="")
        p = subprocess.run([sys.executable, str(SRC / "launcher/prevue_plan.py"), "doctor", json.dumps(plan), "0", "true",
                            "http://127.0.0.1:1/", f, json.dumps(status), "false", "", "false", "", "", "", ""],
                           capture_output=True, text=True, env=env)
        out = json.loads(p.stdout)
        self.assertEqual(shlex.split(out["next"]), [SELF, "warmup", f, "--resources-from", ":wear"], out)


class CallerCli(test_lang.CliCase):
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
