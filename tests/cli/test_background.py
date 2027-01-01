import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(__file__))
from concurrent.futures import ThreadPoolExecutor
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import patch

from cli_source import copy_client, sdk_argv
from launcher import prevue_plan as P  # noqa: E402
from launcher import prevue_background as B  # noqa: E402
from launcher.call import Call, worker_argv  # noqa: E402
from mcp import prevue_mcp as M  # noqa: E402
from test_plan import Repo, fake_jdk, fake_sdk  # noqa: E402
from test_warmup import FAKE  # noqa: E402
from test_toolchain_baked import COMPILER, LAYOUTLIB, LIB, write_env  # noqa: E402

PLUGIN = os.path.realpath(os.path.join(os.path.dirname(__file__), "..", "..", "plugin"))
SLOW = FAKE.replace("import json, os, sys, time\n", """import json, os, sys, time
time.sleep(float(os.environ.get("FAKE_SLEEP") or 0))
if os.environ.get("FAKE_BROKEN"):
    sys.stderr.write("FAILURE: Build failed with an exception.\\n> Could not resolve com.example:lib:1.0\\n"); sys.exit(1)
""", 1)


@unittest.skipUnless(os.name == "nt", "uses the Windows background start gate")
class WindowsBackground(unittest.TestCase):
    def test_stop_mine_between_reservation_and_release_does_not_run_worker(self):
        with tempfile.TemporaryDirectory() as tmp, ThreadPoolExecutor(max_workers=1) as pool:
            directory = Path(tmp)
            record, log, runs, ran = (str(directory / name) for name in ("preparing.json", "log", "runs", "ran"))
            owner, other = (str(directory / name) for name in ("installation", "other"))
            launch, write = subprocess.Popen, os.write
            supervisors = []
            stopping = None

            def launch_supervisor(*args, **kwargs):
                if Path(record).exists():
                    self.assertEqual(json.loads(Path(record).read_text(encoding="utf-8"))["root"], owner)
                supervisor = launch(*args, **kwargs)
                supervisors.append(supervisor)
                return supervisor

            def stop_before_release(fd, data):
                nonlocal stopping
                self.assertEqual(B.stop([record], root=other), ([], []))
                stopping = pool.submit(B.stop, [record], root=owner)
                deadline = time.monotonic() + 5
                while not any(directory.glob("*.stop")) and not stopping.done() and time.monotonic() < deadline:
                    time.sleep(0.01)
                return write(fd, data)

            with patch.object(B.subprocess, "Popen", side_effect=launch_supervisor), \
                    patch.object(B.os, "write", side_effect=stop_before_release):
                B.start(record, log, runs, "warmup", owner, "Preview.kt",
                        [sys.executable, "-c", f"from pathlib import Path; Path({ran!r}).touch()"], tmp, B.show_call("Preview.kt"))
            self.assertEqual(stopping.result(timeout=10), ([{"command": "warmup", "file": "Preview.kt"}], []))
            for supervisor in supervisors:
                supervisor.wait(timeout=5)
            self.assertFalse(Path(ran).exists())
            self.assertEqual(B.last_run(runs, "Preview.kt")["outcome"], "Stopped")


class WorkerOutcomes(unittest.TestCase):
    def test_worker_pipe_is_utf8_even_with_a_legacy_console(self):
        with tempfile.TemporaryDirectory() as tmp:
            log = Path(tmp, "servers", "server-18999.log")
            log.parent.mkdir()
            log.write_text("한글 경로\n", encoding="utf-8")
            env = dict(os.environ, PREVUE_HOME=tmp, PYTHONIOENCODING="cp949")
            output = subprocess.check_output(worker_argv(Call(tmp), "log", {}, "18999"), env=env)
            self.assertEqual(output.decode("utf-8").strip(), "한글 경로")

    def test_reservation_winner_finishes_before_the_loser_can_retry(self):
        with tempfile.TemporaryDirectory() as tmp:
            record, log, runs = (str(Path(tmp, name)) for name in ("preparing.json", "log", "runs"))
            following = B.show_call("Preview.kt", "example.Preview", tmp)
            with patch.object(B.host.processes, "start_background", side_effect=[False, True]):
                reply, code = B.start(record, log, runs, "warmup", tmp, "Preview.kt", ["gradle"], tmp, following)
            expected = ("Preparing", 1) if B.host.WINDOWS else ("Started", 0)
            self.assertEqual((reply["outcome"], code), expected)
            self.assertEqual(reply["nextCall"], {"tool": "show", "arguments": {"target": "example.Preview", "project": tmp}})

    def test_background_child_outputs_choice_outcome(self):
        from launcher import worker

        reply = {"ok": False, "nextCall": {"tool": "warmup", "choose": "variant"}}
        output = StringIO()
        request = json.loads(worker_argv(Call("/"), "warmup", {})[-1])
        with patch.object(worker.Launcher, "run", return_value=(reply, 2)), redirect_stdout(output):
            self.assertEqual(worker.main(request), 2)
        result = B.last_json(output.getvalue())
        self.assertEqual((result["outcome"], result["exitCode"]), ("NeedsChoice", 2))


    def test_a_start_without_a_seat_takes_the_port_of_the_environment(self):
        from launcher import worker

        request = json.loads(worker_argv(Call("/"), "start", {"classpath": "/d.json"})[-1])
        with patch.object(worker.Launcher, "run", return_value=({"ok": True}, 0)) as ran, redirect_stdout(StringIO()), \
                patch.dict(os.environ, PREVUE_PORT="18999"):
            worker.main(request)
        ran.assert_called_once_with("start", {"classpath": "/d.json"}, "18999", "")


class Prepared(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.home = os.path.realpath(os.path.join(self.tmp.name, "home"))
        os.makedirs(self.home)
        self.repo = Repo(os.path.realpath(self.tmp.name), [":core:ui", ":app"])
        self.repo.built(":core:ui", "debug", when=time.time())
        self.repo.built(":app", "debug", when=time.time())
        self.apk = self.repo.apk(":app", "debug")
        gradlew = os.path.join(self.repo.root, "gradlew")
        with open(gradlew, "w") as f:
            f.write(SLOW)
        os.chmod(gradlew, 0o755)
        self.file = self.repo.src(":core:ui")
        self.plugin = os.path.join(self.tmp.name, "plugin")
        copy_client(self.plugin)
        write_env(os.path.join(self.plugin, "server", "prevue-env"))
        for rel in (LAYOUTLIB, COMPILER, LIB):
            os.makedirs(os.path.join(self.home, rel))
        self.jdk = fake_jdk(os.path.join(self.tmp.name, "jdk"), "25.0.2")
        self.sdk = fake_sdk(os.path.join(self.tmp.name, "sdk"))
        self.project = os.path.join(self.home, ".prevue", "projects", P.repo_key(self.repo.root))
        self.record = os.path.join(self.project, "preparing.json")
        self.runs = os.path.join(self.project, "warmup-runs.jsonl")

    def tearDown(self):
        B.stop([self.record, os.path.join(self.home, ".prevue", "setup-preparing.json")])
        self.tmp.cleanup()

    def env(self, **extra):
        env = {k: v for k, v in os.environ.items()
               if not k.startswith(("CODEX", "PREVUE_PORT", "PREVUE_PREPARATION", "PREVUE_JDK", "PREVUE_BACKGROUND", "ANTIGRAVITY"))}
        env.update(HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"), GRADLE_USER_HOME=os.path.join(self.home, ".gradle"),
                   PREVUE_JDK=self.jdk, ANDROID_HOME=self.sdk, NO_OPEN="1", FAKE_LOG=os.path.join(self.tmp.name, "gradle.log"),
                   FAKE_APKS=json.dumps({":app": self.apk}), PREVUE_PORT_BASE=os.environ["PREVUE_PORT_BASE"])
        env.update(extra)
        return env

    def prevue(self, name, arguments=None, *, cwd=None, **extra):
        t0 = time.time()
        p = subprocess.run(sdk_argv(name, arguments or {}, tree=os.path.join(self.plugin, "runtime")), capture_output=True, text=True, env=self.env(**extra), cwd=cwd or self.tmp.name, timeout=60)
        lines = p.stdout.strip().splitlines()
        out = json.loads(lines[-1]) if lines and lines[-1].startswith("{") else {"stdout": p.stdout, "stderr": p.stderr}
        return p.returncode, out, time.time() - t0

    def begin(self, sleep="20", **extra):
        code, out, took = self.prevue("warmup", dict(file=self.file, resourcesFrom=":app", background=True), FAKE_SLEEP=sleep, **extra)
        self.assertEqual((code, out.get("outcome")), (0, "Started"), out)
        return out, took

    def finished(self, seconds=30):
        deadline = time.time() + seconds
        while os.path.exists(self.record):
            self.assertLess(time.time(), deadline, "the background warmup didn't finish")
            time.sleep(0.2)
        with open(self.runs) as f:
            return json.loads(f.read().strip().splitlines()[-1])


class Background(Prepared):
    def test_백그라운드_warmup_은_바로_Started_로_돌아오고_다음은_show_다(self):
        out, took = self.begin()
        self.assertLess(took, 5)
        self.assertEqual(out["nextCall"], {"tool": "show", "arguments": {"target": self.file}})
        self.assertEqual(out["preparing"][0]["command"], "warmup")
        self.assertEqual(out["preparing"][0]["log"], os.path.join(self.project, "warmup-background.log"))
        self.assertTrue(os.path.exists(self.record))

    def test_도는_동안_두_번째_warmup_은_백그라운드든_아니든_Preparing_으로_거절한다(self):
        self.begin()
        for background in (False, True):
            code, out, _ = self.prevue("warmup", dict(file=self.file, background=background))
            self.assertEqual((code, out["outcome"], out["preparing"][0]["command"]), (1, "Preparing", "warmup"), out)
            self.assertEqual(out["nextCall"]["tool"], "show")

    def test_도는_동안_doctor_는_바로_준비_중과_경과_초를_답하고_묻지_않는다(self):
        self.begin()
        time.sleep(1.2)
        code, out, took = self.prevue("doctor", {"file": self.file})
        self.assertLess(took, 5)
        self.assertEqual((code, out["missing"], out["nextCall"]["tool"]), (1, ["preparing", "server"], "show"), out)
        self.assertGreaterEqual(out["preparing"][0]["elapsedSeconds"], 1)
        self.assertNotIn("ask", out)

    def test_도는_동안_show_는_기다렸다가_아직이면_Preparing_으로_답한다(self):
        self.begin()
        code, out, took = self.prevue("show", {"target": self.file, "timeout": 1})
        self.assertEqual((code, out["outcome"]), (3, "Preparing"), out)
        self.assertIn("preparing", out["missing"])
        self.assertNotIn("ask", out)
        self.assertGreaterEqual(took, 1)

    def test_끝나면_기록을_지우고_요약_한_줄에_start_인자를_남긴다(self):
        self.begin(sleep="0.5")
        line = self.finished()
        self.assertEqual((line["background"], line["command"], line["outcome"], line["exitCode"]), (True, "warmup", "Done", 0))
        self.assertTrue(os.path.isfile(line["start"]["classpath"]))
        self.assertEqual(B.handoff(self.runs, self.file), {key: line["start"][key] for key in ("classpath", "resourcesFrom")})
        code, out, _ = self.prevue("doctor", {"file": self.file})
        self.assertEqual((out["missing"], out["nextCall"]["tool"]), (["server"], "show"), out)
        self.assertNotIn("lastRun", out)

    def test_실패하면_다음_doctor_가_lastRun_과_다시_묻는_질문을_싣는다(self):
        self.begin(sleep="0", FAKE_BROKEN="1")
        self.assertEqual(self.finished()["outcome"], "Failed")
        code, out, _ = self.prevue("doctor", {"file": self.file})
        self.assertIn("dump", out["missing"])
        self.assertEqual((out["lastRun"]["command"], out["lastRun"]["outcome"]), ("warmup", "Failed"))
        self.assertTrue(out["lastRun"]["error"])
        with open(out["lastRun"]["log"]) as f:
            self.assertIn("Could not resolve com.example:lib:1.0", f.read())
        self.assertIn("ask", out)

    def test_상한을_넘기면_멈추고_TimedOut_을_남긴다(self):
        self.begin(sleep="30", PREVUE_BACKGROUND_LIMIT="1")
        self.assertEqual(self.finished(seconds=15)["outcome"], "TimedOut")
        code, out, _ = self.prevue("doctor", {"file": self.file})
        self.assertEqual(out["lastRun"]["outcome"], "TimedOut")

    def test_프로세스가_죽어_남은_기록은_다음_호출이_치운다(self):
        gone = subprocess.Popen(["true"])
        gone.wait()
        os.makedirs(self.project, exist_ok=True)
        with open(self.record, "w") as f:
            json.dump({"command": "warmup", "started": time.time(), "pid": gone.pid, "log": "x", "root": self.plugin}, f)
        code, out, _ = self.prevue("doctor", {"file": self.file})
        self.assertNotIn("preparing", out["missing"])
        self.assertFalse(os.path.exists(self.record))

    def test_저장소_stop_은_서버가_없어도_그_저장소의_warmup_을_멈춘다(self):
        self.begin()
        code, out, took = self.prevue("stop", cwd=self.repo.root)
        self.assertEqual((code, out["stoppedPreparing"]), (0, [{"command": "warmup", "file": self.file}]), out)
        self.assertLess(took, 15)
        self.assertEqual(self.finished(seconds=5)["outcome"], "Stopped")

    def setup_running(self):
        record = os.path.join(self.home, ".prevue", "setup-preparing.json")
        sleeper = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"], start_new_session=True)
        self.addCleanup(lambda: sleeper.poll() is None and os.killpg(sleeper.pid, signal.SIGKILL))
        with open(record, "w") as f:
            json.dump({"command": "setup", "started": time.time(), "pid": sleeper.pid, "log": "x", "root": self.plugin}, f)
        return record, sleeper

    def test_stop_mine_은_이_체크아웃의_warmup_만_setup_은_all_만_멈춘다(self):
        record, sleeper = self.setup_running()
        self.begin()
        code, out, _ = self.prevue("stop", {"mine": True})
        self.assertEqual(out["stoppedPreparing"], [{"command": "warmup", "file": self.file}], out)
        self.assertTrue(os.path.exists(record))
        self.assertIsNone(sleeper.poll())
        code, out, _ = self.prevue("stop", {"all": True})
        self.assertEqual(out["stoppedPreparing"], [{"command": "setup"}], out)
        sleeper.wait(10)
        self.assertFalse(os.path.exists(record))

    def test_격리한_홈의_stop_all_은_공용_홈의_준비를_두고_자기_것만_멈춘다(self):
        record, sleeper = self.setup_running()
        self.begin()
        isolated = os.path.join(self.tmp.name, "isolated")
        code, out, _ = self.prevue("stop", {"all": True}, PREVUE_HOME=isolated)
        self.assertEqual((code, out.get("stoppedPreparing")), (0, None), out)
        self.assertIsNone(sleeper.poll())
        self.assertTrue(os.path.exists(record) and os.path.exists(self.record))
        code, out, _ = self.prevue("stop", {"all": True})
        self.assertEqual(sorted(item["command"] for item in out["stoppedPreparing"]), ["setup", "warmup"], out)
        self.begin(PREVUE_HOME=isolated)
        code, out, _ = self.prevue("stop", {"all": True})
        self.assertEqual((code, out.get("stoppedPreparing")), (0, None), out)
        self.assertTrue(os.path.exists(self.record))
        code, out, _ = self.prevue("stop", {"all": True}, PREVUE_HOME=isolated)
        self.assertEqual(out["stoppedPreparing"], [{"command": "warmup", "file": self.file}], out)

    def test_도는_동안_두_번째_setup_은_Preparing_으로_거절한다(self):
        self.setup_running()
        code, out, _ = self.prevue("setup")
        self.assertEqual((code, out["outcome"], out["preparing"][0]["command"]), (1, "Preparing", "setup"), out)
        self.assertNotIn("nextCall", out)

    def test_고를_것을_남기고_끝났으면_doctor_가_그_고르기를_묻는다(self):
        choice = P.call("warmup", file=self.file, choose="resourcesFrom", options=[":app", ":wear"])
        last = {"command": "warmup", "outcome": "NeedsChoice", "log": "x", "ask": P.say("choose-app"), "nextCall": choice}
        out, rc = P.doctor(*self.repo.plan(":core:ui", self.file), False, "", self.file, "", False, "", {"HOME": self.home},
                           last_runs=[last])
        self.assertEqual(out["lastRun"]["outcome"], "NeedsChoice")
        self.assertEqual((out["nextCall"]["choose"], out["options"]), ("resourcesFrom", [":app", ":wear"]))
        self.assertTrue(out["ask"].startswith(P.say("choose-app")))

    def test_다른_파일의_요약_줄은_넘겨받지도_lastRun_으로_싣지도_않는다(self):
        os.makedirs(self.project, exist_ok=True)
        other = self.repo.src(":app")
        dump = os.path.join(self.project, "app-debug.json")
        open(dump, "w").close()
        with open(self.runs, "w") as f:
            f.write(json.dumps({"background": True, "command": "warmup", "outcome": "Done", "file": other, "start": {"classpath": dump}}) + "\n")
        self.assertIsNone(B.handoff(self.runs, self.file))
        self.assertEqual(B.handoff(self.runs, other), {"classpath": dump})
        with open(self.runs, "a") as f:
            f.write(json.dumps({"background": True, "command": "warmup", "outcome": "NeedsChoice", "file": other}) + "\n")
        self.assertIsNone(B.last_run(self.runs, self.file))
        self.assertEqual(B.last_run(self.runs, other)["outcome"], "NeedsChoice")

    def test_고른_warmup_이_도는_동안에는_고르기를_다시_묻지_않는다(self):
        r = Repo(os.path.realpath(self.tmp.name), [":core:ui", ":app", ":wear"])
        f = r.src(":core:ui")
        r.built(":core:ui", "debug")
        r.apk(":app", "debug")
        r.apk(":wear", "debug")
        plan = P.plan(r.root, ":core:ui", f, True, "/jdk\t테스트", r.projects)
        self.assertEqual(plan[1], 2)
        out, rc = P.doctor(*plan, False, "", f, "", False, "", {"HOME": self.home},
                           preparing=[{"command": "warmup", "elapsedSeconds": 1, "log": "x"}])
        self.assertEqual((rc, out["missing"], out["nextCall"]["tool"]), (1, ["preparing", "server"], "show"))
        self.assertNotIn("ask", out)
        self.assertNotIn("choose", out)

    def test_서버가_그리는_모듈은_같은_저장소의_warmup_이_돌아도_준비_중이_아니다(self):
        dump = self.repo.dump(":core:ui", "debug")
        out, rc = P.doctor(*P.plan(self.repo.root, ":core:ui", self.file, True, "/jdk\t테스트", self.repo.projects), True,
                           "http://127.0.0.1:8800/", self.file, ":core:ui", False, "", {"HOME": self.home},
                           preparing=[{"command": "warmup", "elapsedSeconds": 1, "log": "x"}])
        self.assertNotIn("preparing", out["missing"])

    def test_setup_만_돌고_덤프가_없으면_show_는_Preparing_이_아니라_덤프를_묻는다(self):
        record, _ = self.setup_running()
        shutil.rmtree(os.path.join(self.home, ".prevue", "toolchain"))
        code, out, _ = self.prevue("show", {"target": self.file, "timeout": 1})
        self.assertEqual(out["missing"][:2], ["preparing", "dump"], out)
        self.assertEqual(code, 3)
        self.assertNotEqual(out.get("outcome"), "Preparing", out)
        self.assertIn("ask", out)

    def test_상한_값이_숫자가_아니어도_명령이_죽지_않는다(self):
        code, out, _ = self.prevue("doctor", {"file": self.file}, PREVUE_BACKGROUND_LIMIT="30m")
        self.assertIn("missing", out)

    def test_덤프는_떴지만_고를_것이_남았으면_서버를_띄우지_않고_고르기를_묻는다(self):
        r = Repo(os.path.realpath(self.tmp.name), [":core:ui", ":app", ":legacy"])
        f = r.src(":core:ui")
        r.dump(":core:ui", "debug")
        plan = P.plan(r.root, ":core:ui", f, True, "/jdk\t테스트", r.projects)
        self.assertEqual(P.doctor(*plan, False, "", f, "", False, "", {"HOME": self.home})[0]["missing"], ["server"])
        choice = P.call("warmup", file=f, choose="resourcesFrom", options=[":app", ":legacy"])
        last = {"command": "warmup", "outcome": "NeedsChoice", "log": "x", "ask": P.say("choose-app"), "nextCall": choice}
        out, rc = P.doctor(*plan, False, "", f, "", False, "", {"HOME": self.home}, last_runs=[last])
        self.assertEqual(out["missing"], ["dump", "server"])
        self.assertEqual((out["nextCall"]["choose"], out["options"]), ("resourcesFrom", [":app", ":legacy"]))
        self.assertIsNone(P.autostart(out))

    def test_MCP_warmup_은_인자_없이도_백그라운드로_바로_돌아온다(self):
        with mock.patch.dict(os.environ, self.env(FAKE_SLEEP="20"), clear=True):
            t0 = time.time()
            result = M.call("warmup", {"file": self.file, "resourcesFrom": ":app"})
            took = time.time() - t0
        self.assertFalse(result["isError"], result)
        self.assertEqual(json.loads(result["content"][0]["text"])["outcome"], "Started")
        self.assertLess(took, 5)


if __name__ == "__main__":
    unittest.main()
