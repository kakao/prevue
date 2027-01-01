"""launcher/server_records.py — 서버 기록이 살아 있는 서버를 가리키는가. 실행: python3 -m unittest discover -s tests/cli

판정(state)은 kill -0 · 명령줄을 주입해 본다. 끝의 통합 검사는 PREVUE_HOME 을 임시 디렉터리로 돌려 공용 실행 함수를 친다 —
재부팅 뒤 남은 기록이 남의 pid 를 산 서버로 읽어 networkBlocked 를 내던 회귀(2026-10-05)를 그대로 재현한다.
"""

import contextlib
import itertools
import json
import os
from pathlib import Path
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import textwrap
import threading
import time
import unittest
from unittest import mock

from cli_source import sdk_argv, SRC, copy_checkout, copy_client
from launcher import auth, host
from launcher.auth import AuthenticationFailed
from launcher.call import Call
from launcher.lifecycle import Launcher
from launcher.seats import Seats, repo_key
from launcher import server_records as R  # noqa: E402
from test_plan import fake_jdk, fake_sdk  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "plugin"))
BOOT = 1791192312.0   # 실측 머신의 부팅 시각(2026-10-05 18:25:12 KST)
DAY = 86400
JAVA = "/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/java"
SERVER = JAVA + " -Xmx3g -cp /p/prevue.jar prevue.server.MainKt --layoutlib /a b/layoutlib --port %s --root /w"
SPARE = itertools.count(20000 + os.getpid() % 5000)


def free_port():
    """아무도 듣지 않는 포트. 샌드박스가 소켓을 막으면 번호만 고른다 — 거기서는 curl 도 막혀 어차피 닿지 않는다."""
    try:
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            return s.getsockname()[1]
    except OSError:
        return next(SPARE)


def prevue_env(home, **extra):
    env = {k: v for k, v in os.environ.items() if k != "PREVUE_PORT"}
    env.update(PREVUE_HOME=home, NO_OPEN="1", **extra)
    return env


def kill_says(answer):
    return lambda pid: answer


def command_is(text):
    return lambda pid: text


class State(unittest.TestCase):
    def state(self, kill, command, mtime=BOOT + 3600, text="419\n", port=49319):
        return R.state(text, port, mtime, BOOT, kill, command)

    def test_재부팅_뒤_root_가_물려받은_pid_는_서버가_아니다(self):
        self.assertEqual(self.state(kill_says("eperm"), command_is("/usr/sbin/systemsoundserverd"), BOOT - DAY), "gone")

    def test_명령줄을_못_읽는_샌드박스에서는_부팅_전_기록이라_죽은_것이다(self):
        self.assertEqual(self.state(kill_says("eperm"), command_is(None), BOOT - DAY), "stale")

    def test_같은_사용자가_물려받은_pid_도_서버가_아니다(self):
        self.assertEqual(self.state(kill_says("ok"), command_is("<defunct>"), text="18961\n", port=58588), "gone")

    def test_그_포트의_서버면_산다(self):
        self.assertEqual(self.state(kill_says("ok"), command_is(SERVER % 49319)), "server")

    def test_다른_자리의_서버가_물려받은_pid_는_이_자리의_것이_아니다(self):
        self.assertEqual(self.state(kill_says("ok"), command_is(SERVER % 8792)), "gone")

    def test_샌드박스_밖에서_띄운_서버는_못_봐도_산_것이다(self):
        self.assertEqual(self.state(kill_says("eperm"), command_is(None)), "unknown")

    def test_명령줄이_서버면_쓴_시각이_어긋나도_산다(self):
        self.assertEqual(self.state(kill_says("ok"), command_is(SERVER % 49319), BOOT - DAY), "server")

    def test_부팅_직후의_시계_조정은_부팅_전으로_읽지_않는다(self):
        self.assertEqual(self.state(kill_says("eperm"), command_is(None), BOOT - R.BOOT_SLACK + 1), "unknown")

    def test_명령줄을_읽는_사이에_끝났다(self):
        answers = iter(["ok", "esrch"])
        self.assertEqual(self.state(lambda pid: next(answers), command_is(None)), "gone")

    def test_pid_가_아니면_죽은_것(self):
        for text in ("", "\n", "abc", "0", "-1"):
            with self.subTest(text=text):
                self.assertEqual(self.state(kill_says("ok"), command_is(SERVER % 49319), text=text), "gone")

    def test_pid_로_쓸_수_없는_큰_수는_없는_것(self):
        self.assertEqual(R.host.processes.signal0(99999999999), "esrch")

    def test_명령줄의_낱말로_가른다(self):
        self.assertTrue(R.ours(SERVER % 8792, 8792))
        self.assertFalse(R.ours(SERVER % 8792, 879))
        self.assertFalse(R.ours("vim /w/src/prevue/server/MainKt.kt --port 8792", 8792))
        self.assertFalse(R.ours(JAVA + " prevue.server.MainKt --root /w", 8792))

    def test_포트는_수로_견준다(self):
        self.assertTrue(R.ours(SERVER % "08792", 8792))
        self.assertFalse(R.ours(SERVER % "8792x", 8792))


class Scan(unittest.TestCase):
    """기록 디렉터리를 훑는다. 산 서버일 수 있는 것만 싣고, clean 이면 부팅 전의 죽은 기록만 지운다."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir)

    def record(self, port, pid, mtime):
        path = os.path.join(self.dir, "server-%s.pid" % port)
        with open(path, "w") as f:
            f.write("%s\n" % pid)
        os.utime(path, (mtime, mtime))
        with open(os.path.join(self.dir, "server-%s.log" % port), "w") as f:
            f.write("log\n")
        return path

    # pid 마다 관찰을 정해 둔다: (kill -0, 명령줄)
    WORLD = {
        419: ("eperm", "/usr/sbin/systemsoundserverd"),   # 부팅 전 기록 · root 가 물려받았다
        420: ("eperm", None),                             # 부팅 전 기록 · 무엇인지 못 본다
        98785: ("esrch", None),                           # 부팅 전 기록 · 없는 pid
        16616: ("esrch", None),
        501: ("ok", SERVER % 8792),
        502: ("eperm", None),
        503: ("ok", SERVER % "08794"),
    }

    def scan(self, **kw):
        return R.scan(self.dir, boot=BOOT, kill=lambda pid: self.WORLD[pid][0], command=lambda pid: self.WORLD[pid][1], **kw)

    def fill(self):
        return {
            "root": self.record(49319, 419, BOOT - DAY), "blind": self.record(49320, 420, BOOT - DAY),
            "old": self.record(49986, 98785, BOOT - DAY), "ended": self.record(49871, 16616, BOOT + 60),
            "live": self.record(8792, 501, BOOT + 60), "outside": self.record(8793, 502, BOOT + 60),
        }

    def test_산_서버일_수_있는_것만_싣고_지우지_않는다(self):
        paths = self.fill()
        self.assertEqual(self.scan(), [("8792", "server"), ("8793", "unknown")])
        self.assertTrue(all(os.path.exists(p) for p in paths.values()))

    def test_clean_은_부팅_전에_쓴_죽은_기록만_지운다(self):
        paths = self.fill()
        self.assertEqual(self.scan(clean=True), [("8792", "server"), ("8793", "unknown")])
        gone = sorted(k for k, p in paths.items() if not os.path.exists(p))
        self.assertEqual(gone, ["old", "root"])
        self.assertEqual(len([n for n in os.listdir(self.dir) if n.endswith(".log")]), 6, "로그는 prevue log 가 읽는다 — 지우지 않는다")
        self.assertFalse([n for n in os.listdir(self.dir) if n.endswith(".gone")])

    def test_포트는_기록_이름의_글자_그대로_돌려준다(self):
        self.record("08794", 503, BOOT + 60)
        self.assertEqual(self.scan(ports={"08794"}), [("08794", "server")])

    def test_기록이_아닌_파일은_보지_않는다(self):
        for name in ("recent-Users_x_repo", "server-8792.log", "server-8792.pid.77.gone", "server-x.pid"):
            open(os.path.join(self.dir, name), "w").close()
        self.assertEqual(self.scan(), [])

    def test_판정이_깨져도_죽었다고_단정하지_않는다(self):
        self.record(8792, 501, BOOT + 60)

        def broken(pid):
            raise RuntimeError("관찰 실패")
        self.assertEqual(R.scan(self.dir, boot=BOOT, kill=broken, command=broken), [("8792", "unknown")])


class Sweep(unittest.TestCase):
    """지우는 사이에 같은 자리에 서버를 띄워 새로 쓴 기록은 살린다."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir)
        self.path = os.path.join(self.dir, "server-8792.pid")
        self.boot = time.time() - 3600

    def write(self, text, mtime=None):
        with open(self.path, "w") as f:
            f.write(text)
        if mtime is not None:
            os.utime(self.path, (mtime, mtime))

    def read(self):
        with open(self.path) as f:
            return f.read()

    def test_부팅_전_기록은_지운다(self):
        self.write("419\n", self.boot - DAY)
        R.sweep(self.path, self.boot)
        self.assertEqual(os.listdir(self.dir), [])

    def test_판정_뒤에_새로_쓴_기록은_되돌린다(self):
        self.write("777\n")   # 훑을 때는 부팅 전이었는데 그 사이 start 가 고쳐 썼다
        R.sweep(self.path, self.boot)
        self.assertEqual((self.read(), os.listdir(self.dir)), ("777\n", ["server-8792.pid"]))

    def test_옮기는_사이에_또_쓴_기록은_그대로_둔다(self):
        self.write("419\n", self.boot - DAY)
        rename = os.rename

        def racing(src, dst):
            rename(src, dst)
            if dst.endswith(".gone"):
                with open(src, "w") as f:
                    f.write("778\n")
        with mock.patch.object(R.os, "rename", racing):
            R.sweep(self.path, self.boot)
        self.assertEqual((self.read(), os.listdir(self.dir)), ("778\n", ["server-8792.pid"]))

    def test_되돌릴_때_더_새_기록이_있으면_그쪽이다(self):
        self.write("777\n")
        rename = os.rename

        def racing(src, dst):
            rename(src, dst)
            if dst.endswith(".gone"):
                with open(src, "w") as f:
                    f.write("778\n")
        with mock.patch.object(R.os, "rename", racing):
            R.sweep(self.path, self.boot)
        self.assertEqual((self.read(), os.listdir(self.dir)), ("778\n", ["server-8792.pid"]))


class BootTime(unittest.TestCase):
    def setUp(self):
        self.boot = host.boot_time()
        if self.boot is None:
            self.skipTest("이 플랫폼에서는 부팅 시각을 읽지 않는다")

    def test_지나간_시각이다(self):
        self.assertLess(self.boot, time.time())
        self.assertGreater(self.boot, time.time() - 3650 * DAY)

    @unittest.skipUnless(sys.platform == "darwin", "macOS")
    def test_macOS_는_kern_boottime_과_같다(self):
        try:
            out = subprocess.run(["sysctl", "-n", "kern.boottime"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL).stdout.decode()
            sec = float(out.split("sec = ")[1].split(",")[0]) + float(out.split("usec = ")[1].split()[0]) / 1e6
        except (OSError, IndexError, ValueError):
            self.skipTest("sysctl kern.boottime 을 못 읽는다(샌드박스)")
        self.assertAlmostEqual(self.boot, sec, delta=1)

    @unittest.skipUnless(sys.platform.startswith("linux") and hasattr(time, "CLOCK_BOOTTIME"), "리눅스")
    def test_리눅스는_잠잔_시간을_포함한다(self):
        self.assertAlmostEqual(self.boot, time.time() - time.clock_gettime(time.CLOCK_BOOTTIME), delta=2)


class LinuxProc(unittest.TestCase):
    """CI 이미지(리눅스)에는 ps 가 없을 수 있어 /proc 을 읽는다 — macOS 에서도 그 길을 본다."""

    def command(self, data=None, error=None):
        m = mock.mock_open(read_data=data)
        if error:
            m.side_effect = error
        with mock.patch.object(host, "WINDOWS", False), \
                mock.patch.object(os.path, "isdir", lambda p: p == "/proc/self"), mock.patch("builtins.open", m):
            return host.command_of(4242)

    def test_명령줄은_NUL_로_갈린_인자다(self):
        cmd = self.command(b"/usr/lib/jvm/bin/java\x00-cp\x00/p/prevue.jar\x00prevue.server.MainKt\x00--port\x008792\x00")
        self.assertTrue(R.ours(cmd, 8792))

    def test_좀비의_명령줄은_비어_서버가_아니다(self):
        self.assertFalse(R.ours(self.command(b""), 8792))

    def test_부팅_시각은_proc_stat_의_btime(self):
        with mock.patch.object(sys, "platform", "linux"), \
                mock.patch("builtins.open", mock.mock_open(read_data="cpu  1 2 3\nbtime 1791192312\nprocesses 9\n")):
            self.assertEqual(host.boot_time(), BOOT)


class Cli(unittest.TestCase):
    """공용 실행 함수를 친다. PREVUE_HOME 을 임시 디렉터리로 돌려 사용자의 ~/.prevue 는 건드리지 않는다.
    pid 1(launchd · init)은 늘 살아 있고 서버가 아니다 — 재부팅 뒤 기록의 pid 를 물려받은 남의 프로세스 자리다."""

    def setUp(self):
        self.home = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.home)
        self.servers = os.path.join(self.home, "servers")
        os.makedirs(self.servers)

    def prevue(self, name, arguments=None, *, port="", home=None, **extra):
        # 저장소 밖(gradlew 없음)에서 친다 — 이 저장소의 자리를 계산하지 않게
        p = subprocess.run(sdk_argv(name, arguments or {}, port=port), cwd=self.home, env=prevue_env(home or self.home, **extra),
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
        return p.returncode, json.loads(p.stdout.decode().strip().splitlines()[-1])

    def record(self, pid, mtime=None):
        port = free_port()
        path = os.path.join(self.servers, "server-%d.pid" % port)
        with open(path, "w") as f:
            f.write("%d\n" % pid)
        if mtime is not None:
            os.utime(path, (mtime, mtime))
        return port, path

    def need_command(self, pid):
        if host.command_of(pid) is None:
            self.skipTest("pid %d 의 명령줄을 못 읽는다(ps · /proc 없음 또는 샌드박스)" % pid)

    def boot(self):
        b = host.boot_time()
        if b is None:
            self.skipTest("이 플랫폼에서는 부팅 시각을 읽지 않는다")
        return b

    # 회귀(2026-10-05): 재부팅 뒤 기록의 pid 를 root 의 systemsoundserverd 가 물려받아 status 가 networkBlocked 로 멈췄다
    def test_재부팅_전_기록은_산_pid_라도_서버가_아니다(self):
        _, path = self.record(1, self.boot() - DAY)
        rc, out = self.prevue("status")
        self.assertEqual(rc, 3)
        self.assertNotIn("networkBlocked", out)
        self.assertIn("No running server", out["error"])
        self.assertTrue(os.path.exists(path), "status 는 기록을 읽기만 한다")

    def test_자리를_준_status_도_서버가_없다고_답한다(self):
        port, _ = self.record(1, self.boot() - DAY)
        rc, out = self.prevue("status", port=port)
        self.assertEqual((rc, out.get("server"), "networkBlocked" in out), (3, False, False))

    def test_이번_부팅의_기록이라도_남의_pid_면_서버가_아니다(self):
        self.need_command(1)
        self.record(1)
        rc, out = self.prevue("status")
        self.assertEqual((rc, "networkBlocked" in out), (3, False))

    # 실측의 58588 — 끝났지만 아직 거두지 않은 같은 사용자의 프로세스(좀비)에도 kill -0 이 성공한다
    def test_좀비가_된_같은_사용자_프로세스도_서버가_아니다(self):
        child = os.fork()
        if child == 0:
            os._exit(0)
        self.addCleanup(os.waitpid, child, 0)
        time.sleep(0.3)
        self.need_command(child)
        self.record(child)
        rc, out = self.prevue("status")
        self.assertEqual((rc, "networkBlocked" in out), (3, False))

    def test_닿지_못하는_산_서버는_그대로_networkBlocked(self):
        port = free_port()
        fake = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(120)", "prevue.server.MainKt", "--port", str(port)])
        self.addCleanup(fake.wait)
        self.addCleanup(fake.kill)
        path = os.path.join(self.servers, "server-%d.pid" % port)
        with open(path, "w") as f:
            f.write("%d\n" % fake.pid)
        rc, out = self.prevue("status")
        self.assertEqual((rc, out.get("networkBlocked"), out.get("unreachable")), (3, True, [port]))
        self.assertTrue(os.path.exists(path))
        self.assertIsNone(fake.poll(), "서버에 신호를 보내지 않는다")

    def test_남이_물려받은_pid_의_stop_은_기다리지_않는다(self):
        other = subprocess.Popen(["sleep", "120"])
        self.addCleanup(other.wait)
        self.addCleanup(other.kill)
        self.need_command(other.pid)
        port = free_port()
        with open(os.path.join(self.servers, "server-%d.pid" % port), "w") as f:
            f.write("%d\n" % other.pid)
        t0 = time.time()
        rc, out = self.prevue("stop", port=port)
        self.assertEqual((rc, out.get("ok")), (0, True))
        self.assertLess(time.time() - t0, 10)
        self.assertIsNone(other.poll())

    def test_서버의_stop_은_끝날_때까지_기다린다(self):
        port = free_port()
        fake = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(120)", "prevue.server.MainKt", "--port", str(port)])
        self.addCleanup(fake.wait)
        self.addCleanup(fake.kill)
        with open(os.path.join(self.servers, "server-%d.pid" % port), "w") as f:
            f.write("%d\n" % fake.pid)
        stop = subprocess.Popen(sdk_argv("stop", {}, port=port), cwd=self.home,
                                env=prevue_env(self.home), stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.addCleanup(stop.wait)
        self.addCleanup(stop.kill)
        time.sleep(2)              # 기다리지 않는 stop 은 0.1초 안에 끝난다(실측)
        waiting = stop.poll() is None
        fake.kill()
        fake.wait()
        t0 = time.time()
        out, _ = stop.communicate(timeout=60)
        self.assertTrue(waiting, "서버가 사는 동안 stop 이 끝났다")
        self.assertLess(time.time() - t0, 10, "서버가 끝나면 stop 도 곧 끝난다")
        self.assertEqual((stop.returncode, json.loads(out.decode().strip().splitlines()[-1]).get("ok")), (0, True))

    def broken_server(self, ignore_term=False, root=""):
        """/status 에는 답하고 /shutdown 에는 500 을 내는 가짜 서버 — 클래스를 못 읽는 서버가 그랬다(NoClassDefFoundError).
        거두는 스레드를 붙인다 — 진짜 서버는 launchd · init 이 바로 거두고, 좀비에는 kill -0 이 성공한다."""
        port = free_port()
        code = textwrap.dedent("""
            import http.server, json, signal, sys
            if sys.argv[1] == "1": signal.signal(signal.SIGTERM, signal.SIG_IGN)
            sys.path[:0] = sys.argv[-2:]
            from auth_server import SignedHandler, register
            class H(SignedHandler, http.server.BaseHTTPRequestHandler):
                def log_message(self, *a): pass
                def reply(self):
                    ok = self.path == "/status"
                    body = json.dumps(dict(repo="/r", overlay="/h/.prevue/projects/r/overlay/app", root=sys.argv[-4])).encode() if ok else b"java.lang.NoClassDefFoundError"
                    self.send_response(200 if ok else 500); self.end_headers(); self.wfile.write(body)
                do_GET = do_POST = reply
            server = http.server.HTTPServer(("127.0.0.1", int(sys.argv[3])), H)
            register(server, sys.argv[-3])
            server.serve_forever()
        """)
        fake = subprocess.Popen([sys.executable, "-c", code, "1" if ignore_term else "0", "prevue.server.MainKt", str(port), "--port", str(port), root, self.servers, str(SRC), str(Path(__file__).parent)])
        self.addCleanup(fake.kill)
        threading.Thread(target=fake.wait, daemon=True).start()
        with open(os.path.join(self.servers, "server-%d.pid" % port), "w") as f:
            f.write("%d\n" % fake.pid)
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", port), 0.2).close()
                break
            except OSError:
                time.sleep(0.05)
        self.need_command(fake.pid)
        return port, fake

    def test_워크트리_정리는_같은_홈의_다른_서버를_남긴다(self):
        self.clean_worktree()

    def test_소스만_갱신해도_이전_배포본의_서버를_정리한다(self):
        for folder in ("runtime", "cli"):
            with self.subTest(folder=folder):
                self.clean_worktree(folder)

    def clean_worktree(self, legacy=None):
        root = Path(self.home).resolve() / (legacy or "checkout")
        copy_checkout(root)
        (root / "tools").mkdir()
        for name in ("dev_client.mts", "stop-worktree.mts", "stop-worktree.py"):
            shutil.copy2(SRC.parent / "tools" / name, root / "tools")
        shutil.copytree(SRC / "clients/sdk", root / "src/clients/sdk")
        packages = root / "node_modules/@prevue"
        packages.mkdir(parents=True)
        for name in ("clients/agent", "clients/sdk", "launcher"):
            (packages / Path(name).name).symlink_to(root / "src" / name)
        if not legacy:
            runtime = root / "build/plugin/runtime"
            subprocess.run(["node", "tools/bundle-client.mjs", str(runtime)], cwd=SRC.parent, check=True)
            shutil.copytree(SRC / "contract", runtime / "contract")
        else:
            copy_client(root / "build/plugin")
            runtime = root / "build/plugin/runtime"
            sdk = (runtime / "clients/agent").rename(runtime / "clients/sdk")
            for module in sdk.glob("*.py"):
                module.write_text(module.read_text().replace("clients.agent", "clients.sdk"))
            if legacy == "cli":
                runtime.rename(root / "build/plugin/cli")
        _, mine = self.broken_server(root=str(root / "plugin"))
        _, demo = self.broken_server(root=str(root / "build/plugin"))
        _, other = self.broken_server(root=str(root.parent / "other/plugin"))
        for expected in (1, 0):
            result = subprocess.run([str(root / "tools/stop-worktree.py")],
                                    cwd=self.home, env=prevue_env(self.home, HOME=self.home),
                                    capture_output=True, text=True, timeout=30, check=True)
            self.assertEqual([json.loads(line)["stopped"] for line in result.stdout.splitlines()], [expected, expected])
            self.assertIsNotNone(mine.poll())
            self.assertIsNotNone(demo.poll())
            self.assertIsNone(other.poll())

    def previous_server(self, repo, root="/previous/plugin", main="prevue.server.MainKt"):
        port = free_port()
        got = os.path.join(self.home, "got-%d" % port)
        code = textwrap.dedent("""
            import socketserver, sys
            class H(socketserver.BaseRequestHandler):
                def handle(self):
                    self.request.settimeout(5)
                    data = self.request.recv(65536)
                    if data: open(sys.argv[1], "ab").write(data)
            socketserver.ThreadingTCPServer(("127.0.0.1", int(sys.argv[2])), H).serve_forever()
        """)
        key = repo_key(repo)
        fake = subprocess.Popen([sys.executable, "-c", code, got, str(port), main, "--classpath", "/h/.prevue/projects/%s/app-debug.json" % key,
                                 "--port", str(port), "--root", root])
        self.addCleanup(fake.kill)
        threading.Thread(target=fake.wait, daemon=True).start()
        Path(self.servers, "server-%d.pid" % port).write_text("%d\n" % fake.pid)
        Path(self.servers, "recent-" + key).write_text(str(port))
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", port), 0.2).close()
                break
            except OSError:
                time.sleep(0.05)
        self.need_command(fake.pid)
        return port, fake, got

    def repository(self, name):
        root = Path(self.home).resolve() / name
        root.mkdir()
        (root / "gradlew").touch(mode=0o755)
        return str(root)

    def test_project_stop_ends_the_previous_version_only_for_that_repository(self):
        mine, other = self.repository("mine app"), self.repository("other")
        port, fake, got = self.previous_server(mine)
        kept_port, kept, kept_got = self.previous_server(other)
        rc, out = self.prevue("stop", {"project": mine})
        self.assertEqual((rc, out.get("ok"), out.get("ports")), (0, True, [port]), out)
        self.assertIsNotNone(fake.wait(timeout=5))
        self.assertIsNone(kept.poll())
        rc, out = self.prevue("stop", {"mine": True})
        self.assertEqual((rc, out.get("stopped")), (0, 0), out)
        rc, out = self.prevue("stop", {"all": True})
        self.assertEqual((rc, out.get("servers")), (0, [{"port": kept_port, "repo": repo_key(other)}]), out)
        self.assertIsNotNone(kept.wait(timeout=5))
        self.assertEqual([os.path.exists(path) for path in (got, kept_got)], [False, False])

    def test_previous_version_does_not_block_the_repository(self):
        repo = self.repository("app")
        port, fake, got = self.previous_server(repo)
        rc, out = self.prevue("status", {"project": repo})
        self.assertEqual((rc, out.get("server")), (3, False), out)
        self.assertNotIn("authenticationFailed", out)
        rc, out = self.prevue("status")
        self.assertNotIn("networkBlocked", out)
        seats = Seats("/current/plugin", Path(self.home), 20000)
        self.assertNotIn(seats.choose(repo_key(repo)), (None, str(port)))
        self.assertIsNone(fake.poll())
        self.assertFalse(os.path.exists(got))

    def test_current_server_is_not_mistaken_for_the_previous_version_while_starting(self):
        repo = self.repository("app")
        port, fake, _ = self.previous_server(repo)
        seats = Seats("/current/plugin", Path(self.home), 20000)
        self.assertEqual([seat.port for seat in seats.unauthenticated()], [str(port)])
        folder = auth.session(Path(self.servers), port, "[]")
        for owner in (os.getpid(), fake.pid):
            auth.write(folder / "owner", str(owner))
            self.assertEqual(seats.unauthenticated(), [])
            self.assertEqual(seats.unreachable({str(port)}), [str(port)])
            with self.assertRaises(AuthenticationFailed):
                seats.choose(repo_key(repo))
        auth.write(folder / "owner", "99999999")
        (folder / "respawn").touch()
        self.assertEqual(seats.unauthenticated(), [])
        (folder / "respawn").unlink()
        self.assertEqual([seat.port for seat in seats.unauthenticated()], [str(port)])

    def test_closing_server_without_a_session_keeps_its_seat(self):
        port, fake, _ = self.previous_server(self.repository("app"))
        seats = Seats("/current/plugin", Path(self.home), 20000)
        self.assertEqual(seats.unreachable({str(port)}), [])
        with mock.patch.object(seats, "request", return_value=("", "000", 7)):
            self.assertEqual(seats.unreachable({str(port)}), [str(port)])

    def test_previous_version_root_ignores_trailing_space(self):
        port, _, _ = self.previous_server(self.repository("app"))
        seats = Seats("/current/plugin", Path(self.home), 20000)
        command = host.command_of
        with mock.patch.object(host, "command_of", lambda pid: command(pid).strip() + " "):
            self.assertEqual([seat.root for seat in seats.unauthenticated()], ["/previous/plugin"])

    def test_unidentified_program_on_the_recent_port_blocks_and_survives(self):
        repo = self.repository("app")
        port, fake, got = self.previous_server(repo, main="someone.else.Main")
        with mock.patch.object(Seats, "alive", return_value=[(str(port), "unknown")]):
            with self.assertRaises(AuthenticationFailed):
                Seats("/current/plugin", Path(self.home), 20000).choose(repo_key(repo))
        self.prevue("stop", {"project": repo})
        self.prevue("stop", {"all": True})
        self.assertIsNone(fake.poll())
        self.assertFalse(os.path.exists(got))

    def test_종료_요청을_처리하지_못하는_서버도_내리고_센다(self):
        port, fake = self.broken_server()
        key = os.path.join(self.servers, "server-%d.jarkey" % port)
        with open(key, "w") as f:
            f.write("k1\n")
        jars = os.path.join(self.servers, "jars-k1")
        fresh = os.path.join(self.servers, "jars-k2")       # 다른 시작이 막 만들어 쓰려는 복사본
        legacy = os.path.join(self.servers, "server-%d.jars" % port)
        for d in (jars, fresh, legacy):
            os.makedirs(d)
        old = time.time() - 3600
        os.utime(jars, (old, old))
        t0 = time.time()
        rc, out = self.prevue("stop", {"all": True})
        self.assertEqual((rc, out.get("ok"), out.get("stopped")), (0, True, 1))
        self.assertLess(time.time() - t0, 10, "HTTP 오류면 기다리지 않고 신호로 내린다")
        self.assertIsNotNone(fake.wait(timeout=5))
        self.assertEqual([os.path.exists(p) for p in (key, jars, legacy)], [False, False, False],
                         "내린 서버의 jar 표 · 오래 아무도 가리키지 않은 복사본 · 옛 자리의 복사본을 지운다")
        self.assertTrue(os.path.exists(fresh), "막 만든 복사본은 다른 시작이 쓰려는 것일 수 있어 둔다")

    def test_격리한_홈의_stop_all_은_공용_홈의_서버를_내리지_않는다(self):
        port, fake = self.broken_server()
        isolated = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, isolated)
        rc, out = self.prevue("stop", {"all": True}, home=isolated, HOME=self.home)
        self.assertEqual((rc, out.get("stopped")), (0, 0), out)
        self.assertIsNone(fake.poll())
        rc, out = self.prevue("stop", {"all": True}, HOME=self.home)
        self.assertEqual((rc, out.get("stopped")), (0, 1), out)

    def test_TERM_을_무시하는_서버는_KILL_로_내린다(self):
        port, fake = self.broken_server(ignore_term=True)
        rc, out = self.prevue("stop", port=port)
        self.assertEqual((rc, out.get("ok"), out.get("ports")), (0, True, [port]))
        self.assertEqual(fake.wait(timeout=5), -signal.SIGKILL)

    def test_clean_은_부팅_전의_죽은_기록을_지우고_로그는_둔다(self):
        boot = self.boot()
        _, old = self.record(99999999, boot - DAY)       # 없는 pid
        _, ended = self.record(99999998)                 # 이번 부팅에 끝났다
        log = old[:-len(".pid")] + ".log"
        open(log, "w").close()
        self.assertEqual(R.scan(self.servers, boot=boot, clean=True), [])
        self.assertEqual((os.path.exists(old), os.path.exists(ended), os.path.exists(log)), (False, True, True))


class MainClass(unittest.TestCase):
    """ours() 가 찾는 메인 클래스는 서버를 띄우는 두 곳이 넘긴다 — 실행기 start 의 RUN, 렌더 스레드를 잃은 서버가 자기를
    다시 띄우는 Respawn.start(Main.kt). 한 곳만 바꾸면 산 서버가 모두 gone 이 되어, 닿지 못하는 산 서버 자리에 둘째 서버를 띄우고
    stop 이 끝나기를 기다리지 않는다. 명령줄이 실제로 그렇게 짜이는지는 Launch 가 본다(명령줄을 읽을 수 있을 때)."""

    def source(self, *path):
        with open(os.path.join(ROOT, *path), encoding="utf-8") as f:
            return f.read()

    def test_서버를_띄우는_두_곳이_같은_메인_클래스를_넘긴다(self):
        self.assertIn('"-cp", cp, "%s"' % R.SERVER_MAIN, (SRC / "launcher/lifecycle.py").read_text())
        self.assertIn('Respawn.start("%s", ' % R.SERVER_MAIN, self.source("..", "src", "server", "app", "src", "main", "kotlin", "prevue", "server", "lifecycle", "Main.kt"))


class ForceExit(unittest.TestCase):
    def test_unconfirmed_exit_after_both_signals_is_failure(self):
        launcher = Launcher(Call("/"))
        with mock.patch.object(launcher, "pid", return_value=123), \
                mock.patch.object(launcher.seats, "alive", return_value=[("8791", "unknown")]), \
                mock.patch("os.kill") as send, \
                mock.patch.object(host.processes, "signal0", return_value="ok"), \
                mock.patch("time.sleep"):
            self.assertFalse(launcher.force_exit("8791"))
        if host.WINDOWS:
            send.assert_not_called()
        else:
            self.assertEqual(send.call_args_list, [mock.call(123, signal.SIGTERM), mock.call(123, signal.SIGKILL)])


class Launch(unittest.TestCase):
    """공용 실행 함수 start 를 친다. 플러그인 디렉터리를 임시로 꾸며 server/prevue-env 를 둔다 — CI 는 툴체인을 굽기 전에
    이 테스트를 돌린다. PREVUE_JDK 의 java 는 HTTP 를 열지 않고 받은 인자를 문 채 잔다 — start 가 그것을 띄우면 뜨기를 30초
    기다리므로 기록을 보고 끊는다."""

    SLEEP = "import time; time.sleep(30)"

    def setUp(self):
        self.home = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.home)
        plugin = os.path.join(self.home, "plugin")
        copy_client(plugin)
        build = os.path.join(plugin, "server")
        os.makedirs(build)
        with open(os.path.join(build, "prevue-env"), "w") as f:
            for k in ("PREVUE_CP", "PREVUE_LAYOUTLIB", "PREVUE_COMPILER", "PREVUE_LIB", "PREVUE_BRIDGE", "PREVUE_VIEWER"):
                f.write('%s="$DIST/server/%s"\n' % (k, k.lower()))
        for toolchain in ("prevue_layoutlib", "prevue_compiler", "prevue_lib"):   # start 는 툴체인 폴더가 있어야 구운 것으로 본다
            os.makedirs(os.path.join(build, toolchain))
        for jar in ("prevue_cp", "prevue_bridge"):
            open(os.path.join(build, jar), "w").close()
        self.java = os.path.join(self.home, "jdk", "bin", "java")
        os.makedirs(os.path.dirname(self.java))
        with open(self.java, "w") as f:
            f.write("#!/bin/sh\nexec '%s' -c '%s' \"$0\" \"$@\"\n" % (sys.executable, self.SLEEP))
        os.chmod(self.java, 0o755)
        self.tree = os.path.join(plugin, "runtime")
        self.servers = os.path.join(self.home, "servers")
        os.makedirs(self.servers)
        self.env = prevue_env(self.home, PREVUE_JDK=os.path.dirname(os.path.dirname(self.java)),
                              ANDROID_HOME=fake_sdk(os.path.join(self.home, "sdk")))
        self.addCleanup(self.put_down)

    def put_down(self):
        pids = []
        for path in Path(self.servers).iterdir():
            if R.RECORD.match(path.name):
                with contextlib.suppress(OSError, ValueError):
                    pids.append(int(path.read_text()))
        for path in Path(self.home).glob("preparations/*/server.json"):
            with contextlib.suppress(OSError, ValueError):
                pids.append(json.loads(path.read_text())["pid"])
        mine = [pid for pid in pids if self.home in (host.command_of(pid) or "")]
        for pid in mine:
            with contextlib.suppress(ProcessLookupError):
                os.kill(pid, signal.SIGKILL)
        deadline = time.monotonic() + 10
        while any(self.home in (host.command_of(pid) or "") for pid in mine):
            self.assertLess(time.monotonic(), deadline, "start 가 띄운 프로세스가 내려가지 않는다")
            time.sleep(0.02)

    def launched(self, port):
        """start 가 띄운 가짜 서버의 pid. 기록은 fork 직후에 써지고, 그 pid 는 bash → python(setsid) → sh(가짜 java) → python(잠) 으로
        exec 를 잇는다. 리눅스는 exec 하는 사이 /proc/<pid>/cmdline 을 비워 돌려주므로(scan 이 gone 으로 읽는다) 마지막 exec 인 잠이 보일 때까지 기다린다."""
        path = os.path.join(self.servers, "server-%s.pid" % port)
        for _ in range(200):
            try:
                with open(path) as f:
                    pid = int(f.read())
                command = host.command_of(pid) or ""
                if self.java in command and self.SLEEP in command:
                    return pid
            except (OSError, ValueError):
                pass
            time.sleep(0.1)
        self.fail("start 가 이 테스트의 java 를 띄우지 않았다")

    def test_start_가_띄운_서버를_그_자리의_서버로_읽는다(self):
        if host.command_of(os.getpid()) is None:
            self.skipTest("명령줄을 못 읽는다(ps · /proc 없음 또는 샌드박스)")
        port = str(free_port())
        start = subprocess.Popen(sdk_argv("start", dict(classpath="/dump.json"), tree=self.tree, port=port), cwd=self.home, env=self.env,
                                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.addCleanup(start.wait)
        self.addCleanup(start.kill)
        self.launched(port)
        self.assertEqual(R.scan(self.servers, {port}, host.boot_time()), [(port, "server")])

    def test_start_reports_log_when_the_child_exits_before_becoming_ready(self):
        Path(self.java).write_text('#!/bin/sh\nprintf "%s\\n" "JVM refused the command" >&2\nexit 1\n')
        port = str(free_port())
        result = subprocess.run(sdk_argv("start", dict(classpath="/dump.json", noOpen=True), tree=self.tree, port=port), cwd=self.home,
                                env=self.env, capture_output=True, text=True, timeout=10)
        self.assertEqual(result.returncode, 3, result.stderr)
        self.assertEqual(json.loads(result.stdout)["error"], "The server didn't start — JVM refused the command")

    def test_server_outlives_start_and_answers_a_new_client_process(self):
        port = str(free_port())
        Path(self.java).write_text(f"#!{sys.executable}\n" + textwrap.dedent("""
            from http.server import BaseHTTPRequestHandler, HTTPServer
            import json
            import os
            import sys

            sys.path[:0] = __TEST_PATHS__
            from auth_server import SignedHandler, register
            class Server(SignedHandler, BaseHTTPRequestHandler):
                def do_GET(self):
                    self.answer({"ok": True, "pid": os.getpid(), "session": os.getsid(0)})

                def do_POST(self):
                    asked = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                    self.answer({"ok": True, "outcome": "BoardDone", "exitCode": 0, "rendered": True, "fresh": True, "asked": [self.path, asked["target"]], "cards": []})

                def answer(self, body):
                    payload = json.dumps(body).encode()
                    self.send_response(200)
                    self.send_header("Content-Length", str(len(payload)))
                    self.end_headers()
                    self.wfile.write(payload)

            server = HTTPServer(("127.0.0.1", int(sys.argv[sys.argv.index("--port") + 1])), Server)
            register(server, os.path.join(os.environ["PREVUE_HOME"], "servers"))
            server.serve_forever()
            """).replace("__TEST_PATHS__", repr([str(SRC), str(Path(__file__).parent)])))
        env = dict(self.env, HOME=self.home)
        started = subprocess.run(sdk_argv("start", dict(classpath="/dump.json", show=os.path.join(self.home, "Fixture.kt"), noOpen=True), tree=self.tree, port=port), cwd=self.home, env=env,
                                 capture_output=True, text=True, timeout=20)
        self.assertEqual(started.returncode, 0, started.stderr or started.stdout)
        queried = subprocess.run(sdk_argv("status", {}, tree=self.tree, port=port), cwd=self.home, env=env,
                                 capture_output=True, text=True, timeout=5)
        self.assertEqual(queried.returncode, 0, queried.stderr or queried.stdout)
        launch, status = json.loads(started.stdout), json.loads(queried.stdout)
        self.assertEqual((launch["ok"], launch["fresh"], launch["exitCode"], launch["asked"]), (True, True, 0, ["/show", os.path.join(self.home, "Fixture.kt")]))
        self.assertEqual(status["session"], status["pid"])

    def start_at(self, port, cwd):
        start = subprocess.Popen(sdk_argv("start", dict(classpath="/dump.json"), tree=self.tree, port=port), cwd=cwd, env=self.env,
                                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.addCleanup(start.wait)
        self.addCleanup(start.kill)
        return start, self.launched(port)

    def set_aside(self, port):
        return sorted(n for n in os.listdir(self.servers) if n.startswith("server-%s." % port) and n.endswith(".log")
                      and n != "server-%s.log" % port)

    def read(self, name):
        with open(os.path.join(self.servers, name)) as f:
            return f.read()

    def test_같은_포트를_다른_저장소가_다시_써도_앞_서버의_로그가_남는다(self):
        if host.command_of(os.getpid()) is None:
            self.skipTest("명령줄을 못 읽는다(ps · /proc 없음 또는 샌드박스)")
        with open(self.java, "w") as f:
            f.write("#!/bin/sh\necho \"띄운 곳 $PWD\"\nexec '%s' -c '%s' \"$0\" \"$@\"\n" % (sys.executable, self.SLEEP))
        repos = [os.path.realpath(os.path.join(self.home, n)) for n in ("repo-a", "repo-b")]
        for r in repos:
            os.makedirs(r)
        port = str(free_port())
        start, pid = self.start_at(port, repos[0])
        os.kill(pid, signal.SIGKILL)
        start.kill()
        start.wait()
        self.start_at(port, repos[1])
        aside = self.set_aside(port)
        self.assertEqual(len(aside), 1, aside)
        self.assertIn("띄운 곳 %s" % repos[0], self.read(aside[0]))
        self.assertIn("띄운 곳 %s" % repos[1], self.read("server-%s.log" % port))

    def test_앞_로그의_실패_줄을_새_서버의_실패로_읽지_않는다(self):
        if host.command_of(os.getpid()) is None:
            self.skipTest("명령줄을 못 읽는다(ps · /proc 없음 또는 샌드박스)")
        port = str(free_port())
        with open(os.path.join(self.servers, "server-%s.log" % port), "w") as f:
            f.write("[prevue 1:00:00] 서버 실패: 앞 서버\n")
        start, _ = self.start_at(port, self.home)
        time.sleep(1.5)
        self.assertIsNone(start.poll(), "뜨는 중인 서버를 기다린다")
        self.assertNotIn("서버 실패", self.read("server-%s.log" % port))
        self.assertIn("서버 실패: 앞 서버", self.read(self.set_aside(port)[0]))

    def test_옮긴_로그는_포트마다_최근_셋만_남고_다른_포트의_것은_그대로다(self):
        if host.command_of(os.getpid()) is None:
            self.skipTest("명령줄을 못 읽는다(ps · /proc 없음 또는 샌드박스)")
        port = str(free_port())
        other = port + "1"
        now = time.time()

        def put(name, age):
            path = os.path.join(self.servers, name)
            with open(path, "w") as f:
                f.write(name)
            os.utime(path, (now - age, now - age))

        for i, age in enumerate((400, 300, 200, 100)):
            put("server-%s.2026010%d-000000.log" % (port, i + 1), age)
            put("server-%s.2026010%d-000000.log" % (other, i + 1), age)
        put("server-%s.log" % port, 50)
        self.start_at(port, self.home)
        aside = self.set_aside(port)
        self.assertEqual(sorted(self.read(n) for n in aside),
                         sorted(["server-%s.log" % port, "server-%s.20260104-000000.log" % port, "server-%s.20260103-000000.log" % port]))
        self.assertEqual(len(self.set_aside(other)), 4)

    def test_java_가_없으면_start_는_서버를_띄우지_않고_JDK_를_말한다(self):
        port = str(free_port())
        env = dict(self.env, PREVUE_JDK=os.path.join(self.home, "no-jdk"))
        p = subprocess.run(sdk_argv("start", dict(classpath="/dump.json"), tree=self.tree, port=port), cwd=self.home, env=env,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
        out = json.loads(p.stdout.decode().splitlines()[-1])
        self.assertEqual((p.returncode, out["ok"], out["missing"]), (3, False, ["jdk"]))
        self.assertIn("PREVUE_JDK", out["tell"])
        self.assertNotIn("preparationViewer", out)
        self.assertFalse(os.path.exists(os.path.join(self.servers, "server-%s.pid" % port)))

    def test_java_가_21_미만이면_start_는_서버를_띄우지_않고_찾은_버전을_말한다(self):
        port = str(free_port())
        jdk = fake_jdk(os.path.join(self.home, "jdk17"), "17.0.12")
        p = subprocess.run(sdk_argv("start", dict(classpath="/dump.json"), tree=self.tree, port=port), cwd=self.home, env=dict(self.env, PREVUE_JDK=jdk),
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
        out = json.loads(p.stdout.decode().splitlines()[-1])
        self.assertEqual((p.returncode, out["missing"], out["jdkVersion"]), (3, ["jdk"], "17"))
        self.assertIn("Java 17", out["error"])
        self.assertFalse(os.path.exists(os.path.join(self.servers, "server-%s.pid" % port)))

    def test_0_으로_시작하는_포트의_산_서버_자리에_둘째_서버를_띄우지_않는다(self):
        port = "0%d" % free_port()
        first = subprocess.Popen([self.java, "-cp", "x", R.SERVER_MAIN, "--port", port])
        self.addCleanup(first.wait)
        self.addCleanup(first.kill)
        path = os.path.join(self.servers, "server-%s.pid" % port)
        with open(path, "w") as f:
            f.write("%d\n" % first.pid)
        p = subprocess.run(sdk_argv("start", dict(classpath="/dump.json"), tree=self.tree, port=port), cwd=self.home, env=self.env,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
        # 응답의 port 가 0 으로 시작해 JSON 수가 아니다(옛 판도 같다) — 글자로 본다
        self.assertEqual((p.returncode, '"networkBlocked":true' in p.stdout.decode()), (3, True))
        with open(path) as f:
            self.assertEqual(int(f.read()), first.pid, "기록은 그대로다")
        self.assertIsNone(first.poll(), "서버에 신호를 보내지 않는다")


if __name__ == "__main__":
    unittest.main()
