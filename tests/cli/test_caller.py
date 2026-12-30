import unittest

from test_plan import P
from clients.agent.commands import addressed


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


class Reread(unittest.TestCase):
    def test_낡은_서버의_warmup_은_plan_이_준_리소스_제공자를_지킨다(self):
        f = "/r/app/src/main/kotlin/A.kt"
        plan = {"ok": True, "module": ":app", "toolchain": True, "classpath": "/x.json",
                "nextCall": {"tool": "warmup", "arguments": {"file": f, "resourcesFrom": ":wear"}}}
        out, _ = P.doctor(plan, 0, True, "http://127.0.0.1:1/", f, ":app", False, "", {}, dstale=["resources"])
        self.assertEqual(out["nextCall"]["arguments"], {"file": f, "resourcesFrom": ":wear"})
