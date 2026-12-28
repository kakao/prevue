import json
import os
import subprocess
import unittest

from legacy import CLI, installed_path
from test_lang import ClientCase


class CliCase(ClientCase):
    path = None

    def run_cli(self, *args):
        env = dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"), PREVUE_JDK=self.jdk,
                   ANDROID_HOME=self.sdk, PATH=self.path or installed_path())
        for name in ("PREVUE_LANG", "ANTIGRAVITY_AGENT"):
            env.pop(name, None)
        env.update(self.agent_env)
        p = subprocess.run([str(CLI), *args], capture_output=True, text=True, cwd=self.tmp.name, env=env)
        return json.loads(p.stdout), p.returncode


class Cli(CliCase):
    def test_doctor_의_next_에_언어가_실린다(self):
        out, code = self.run_cli("doctor", self.file, "--lang", "ko")
        self.assertEqual(code, 1, out)
        self.assertTrue(out["next"].startswith("prevue "), out)
        self.assertTrue(out["next"].endswith(" --lang ko"), out["next"])

    def test_옛_이름_health_는_알_수_없는_명령이다(self):
        p = subprocess.run([str(CLI), "health", self.file], capture_output=True, text=True,
                           cwd=self.tmp.name, env=dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"),
                                                       PATH=installed_path()))
        self.assertEqual((p.returncode, p.stdout), (2, ""))
        self.assertIn("doctor <file>", p.stderr)
        self.assertNotIn("health", p.stderr)

    def test_지운_resolve_는_알_수_없는_명령이다(self):
        p = subprocess.run([str(CLI), "resolve", self.file], capture_output=True, text=True,
                           cwd=self.tmp.name, env=dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"),
                                                       PATH=installed_path()))
        self.assertEqual((p.returncode, p.stdout), (2, ""))
        self.assertIn("doctor <file>", p.stderr)
        self.assertNotIn("resolve", p.stderr)

    def test_show_로_시작하면_승인_뒤_칠_명령에도_언어가_실린다(self):
        out, code = self.run_cli("show", "--lang", "ko", self.file)
        self.assertEqual(code, 3, out)
        self.assertIn("ask", out)
        for key in ("next", "then"):
            if out.get(key, "").startswith("prevue warmup "):
                self.assertEqual(out[key].split()[-3:].count("--background") + out[key].split()[-3:].count("--lang"), 2, out[key])
                self.assertIn(" --lang ko", out[key])
                break
        else:
            self.fail("warmup 명령이 없다: %s" % out)

    def test_언어가_없으면_명령은_그대로다(self):
        out, _ = self.run_cli("doctor", self.file)
        self.assertNotIn("--lang", out["next"])

    def test_언어_태그가_아니면_이유를_말한다(self):
        out, code = self.run_cli("doctor", self.file, "--lang", 'k"o')
        self.assertEqual(code, 2)
        self.assertIn("--lang", out["error"])

    def test_명령_앞의_언어도_받는다(self):
        out, _ = self.run_cli("--lang", "ko", "doctor", self.file)
        self.assertTrue(out["next"].endswith(" --lang ko"), out["next"])

    def test_셸의_로캘은_명령을_막지_않는다(self):
        env = dict(os.environ, HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"), PREVUE_LANG="ko_KR.UTF-8")
        p = subprocess.run([str(CLI), "doctor", self.file], capture_output=True, text=True, env=env)
        self.assertNotIn("--lang", json.loads(p.stdout)["next"])

    def test_셸이_지은_next_에도_언어가_실린다(self):
        out, code = self.run_cli("setup", self.file, "--lang", "ko")
        self.assertEqual((code, out["next"]), (2, "prevue warmup %s --background --lang ko" % self.file))

if __name__ == "__main__":
    unittest.main()
