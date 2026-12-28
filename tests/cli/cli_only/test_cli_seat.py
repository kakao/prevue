import os
import subprocess

from legacy import CLI
from test_seat import FocusServer, ServerSeat


class FocusOptions(ServerSeat):
    handler = FocusServer

    def test_절대_방향은_시스템_UI와_구별되고_가로_인자와_인셋_필드는_보내지_않는다(self):
        FocusServer.waited = []
        env = dict(os.environ, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        cases = [
            (["--device", "duo", "--folded", "--orientation", "landscape-right"],
             {"device": "duo", "folded": True, "orientation": "landscape-right"}),
            (["--size", "fold8-folded-land"], {"size": "fold8-folded-land"}),
            (["--system-ui", "off"], {"systemUi": "off"}),
            (["--edge-to-edge", "on"], {"edgeToEdge": "on"}),
            (["--edge-to-edge", "auto"], {"edgeToEdge": "auto"}),
        ]
        for args, expected in cases:
            with self.subTest(args=args):
                result = subprocess.run([str(CLI), "focus", "0", *args], cwd=self.r.root, env=env, capture_output=True, text=True)
                self.assertEqual(0, result.returncode, result.stdout + result.stderr)
                path, body = FocusServer.waited[-1]
                self.assertEqual("/focus", path)
                self.assertNotIn("off", body)
                for key, value in expected.items():
                    self.assertEqual(value, body[key], body)
                self.assertNotIn("deviceInsets", body)
                self.assertNotIn("landscape", body)

    def test_기기_인셋_켬끔_옵션은_없어_사용법_오류다(self):
        FocusServer.waited = []
        env = dict(os.environ, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        for value in ("on", "off"):
            with self.subTest(value=value):
                result = subprocess.run([str(CLI), "focus", "0", "--device", "s26", "--device-insets", value],
                                        cwd=self.r.root, env=env, capture_output=True, text=True)
                self.assertEqual(2, result.returncode, result.stdout + result.stderr)
                self.assertNotIn("--device-insets", result.stderr)
        self.assertEqual([], FocusServer.waited)

    def test_상대_가로_옵션은_없어_사용법_오류다(self):
        FocusServer.waited = []
        env = dict(os.environ, PREVUE_HOME=os.path.join(self.home, ".prevue"))
        result = subprocess.run([str(CLI), "focus", "0", "--device", "tablet", "--landscape"],
                                cwd=self.r.root, env=env, capture_output=True, text=True)
        self.assertEqual(2, result.returncode, result.stdout + result.stderr)
        self.assertEqual([], FocusServer.waited)
