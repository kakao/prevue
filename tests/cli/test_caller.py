"""next · then 을 응답을 낸 체크아웃의 prevue 로 — 그대로 쳐도 그 체크아웃이 서버를 띄우는가. 실행: python3 -m unittest discover -s tests/cli
PATH 의 prevue 가 이 bin/prevue 면 지금처럼 "prevue …", 아니면(워크트리 · 다른 판 · PATH 에 없음) 이 bin/prevue 의 경로다.
"""

import os
import shlex
import unittest
from unittest import mock

from cli_source import CLI
from clients.cli import next_line
from clients.sdk.commands import addressed, redirected
from test_plan import P, installed_path, search_path
import test_lang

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


class Addressed(unittest.TestCase):
    def arguments(self, slot, repo="/r", lang=""):
        addressed(slot, repo, lang)
        return slot["arguments"]

    def test_파일이_없고_저장소를_쓰는_호출에만_project_를_싣는다(self):
        self.assertEqual(self.arguments(P.call("warmup", module=":app", show=True))["project"], "/r")
        for slot in (P.call("warmup", file="/r/A.kt", project="/r"), P.call("show", target="/r/A.kt"), P.call("setup"),
                     P.call("start", classpath="/d.json"), P.call("doctor", file="/r/A.kt")):
            with self.subTest(slot["tool"]):
                self.assertNotIn("project", self.arguments(slot))

    def test_언어는_호출마다_넘긴_값이다(self):
        self.assertEqual(self.arguments(P.call("setup"), lang="ko"), {"background": True, "lang": "ko"})
        self.assertNotIn("lang", self.arguments(P.call("setup")))


class SetupRefused(unittest.TestCase):
    def test_받은_덤프_인자를_절대경로로_모두_잇는다(self):
        slot = redirected("setup", ["--offline", "--module", ":app", "--project", ".", "--variant", "debug", "--out", "o.json"]).data["nextCall"]
        self.assertEqual(slot["arguments"], {"module": ":app", "project": os.path.abspath("."), "variant": "debug", "out": os.path.abspath("o.json"), "background": True})
        self.assertEqual(next_line.line(slot), "prevue warmup --module :app --project %s --variant debug --out %s --background"
                         % (shlex.quote(os.path.abspath(".")), shlex.quote(os.path.abspath("o.json"))))


class Reread(unittest.TestCase):
    def test_낡은_서버의_warmup_은_plan_이_준_리소스_제공자를_지킨다(self):
        f = "/r/app/src/main/kotlin/A.kt"
        plan = {"ok": True, "module": ":app", "toolchain": True, "classpath": "/x.json",
                "nextCall": {"tool": "warmup", "arguments": {"file": f, "resourcesFrom": ":wear"}}}
        out, _ = P.doctor(plan, 0, True, "http://127.0.0.1:1/", f, ":app", False, "", {}, dstale=["resources"])
        self.assertEqual(out["nextCall"]["arguments"], {"file": f, "resourcesFrom": ":wear"})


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
