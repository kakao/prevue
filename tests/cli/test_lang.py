"""뷰어 언어 --lang(D-110) — 에이전트가 show · open 에 준 언어가 다음 명령과 뷰어 주소에 실리는가. 실행: python3 -m unittest discover -s tests/cli
"""

import io
import json
import os
from pathlib import Path
import subprocess
import unittest
from unittest import mock
from urllib.parse import parse_qs, urlsplit

from cli_source import sdk_argv
from test_plan import Case, P, fake_sdk
from clients.agent.commands import call_of
from launcher import prevue_prepare as preparation

ROOT = Path(__file__).resolve().parents[2] / "plugin"


class Helpers(unittest.TestCase):
    def test_언어가_있으면_뷰어_주소에_싣는다(self):
        self.assertEqual(P.viewer_at(8801), "http://127.0.0.1:8801/")
        self.assertEqual(P.viewer_at(8801, "en"), "http://127.0.0.1:8801/?lang=en")

    def test_셸의_언어_변수는_태그일_때만_쓴다(self):
        self.assertEqual(call_of("/", {"PREVUE_LANG": "ko"}).lang, "ko")
        self.assertEqual(call_of("/", {"PREVUE_LANG": "ko_KR.UTF-8"}).lang, "")
        self.assertEqual(call_of("/", {"PREVUE_LANG": "ko"}, "en").lang, "en")

    def test_준비_화면이_넘기는_뷰어_주소에_언어가_실린다(self):
        state = {"phase": "environment", "server": "http://127.0.0.1:12345/", "id": "a" * 32, "file": "/F.kt", "started": 1, "lang": "ko"}
        with mock.patch.object(preparation, "read_server", return_value=io.StringIO(json.dumps({"root": str(preparation.ROOT)}))):
            self.assertEqual(parse_qs(urlsplit(preparation.handoff(state)).query)["lang"], ["ko"])

    def test_이어받기는_언어가_붙은_뷰어_주소도_읽는다(self):
        with mock.patch.object(preparation, "read_server", return_value=io.StringIO(json.dumps({"viewers": 1}))) as opened:
            self.assertTrue(preparation.reattached("http://127.0.0.1:12345/?lang=ko", wait=1))
        self.assertEqual(opened.call_args[0][0], "http://127.0.0.1:12345/status")


class ClientCase(Case):
    """공용 실행 함수 — 덤프가 없는 모듈이라 승인이 드는 warmup 이 nextCall 이다. 서버를 띄우지 않는다."""

    agent_env = {}

    def setUp(self):
        super().setUp()
        self.r = self.repo(":app")
        os.chmod(os.path.join(self.r.root, "gradlew"), 0o755)
        self.file = self.r.src(":app")
        self.r.built(":app", "debug")
        self.home = os.path.join(self.tmp.name, "home")
        os.makedirs(self.home)
        self.jdk = os.path.join(self.tmp.name, "jdk")
        os.makedirs(os.path.join(self.jdk, "bin"))
        java = os.path.join(self.jdk, "bin", "java")
        open(java, "w").close()
        os.chmod(java, 0o755)
        self.sdk = fake_sdk(os.path.join(self.tmp.name, "sdk"))

    def run_client(self, name, **arguments):
        env = dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"), PREVUE_JDK=self.jdk,
                   ANDROID_HOME=self.sdk)
        for variable in ("PREVUE_LANG", "ANTIGRAVITY_AGENT"):
            env.pop(variable, None)
        env.update(self.agent_env)
        p = subprocess.run(sdk_argv(name, arguments), capture_output=True, text=True, cwd=self.tmp.name, env=env)
        return json.loads(p.stdout), p.returncode


class Language(ClientCase):
    def test_follow_up_uses_the_call_language(self):
        for lang in ("ko", None):
            out, _ = self.run_client("doctor", file=self.file, **({"lang": lang} if lang else {}))
            self.assertEqual(out["nextCall"]["arguments"].get("lang"), lang)
