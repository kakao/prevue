"""실행기의 툴체인 판정 — 구운 prevue-env 가 있어도 그것이 가리키는 공유 툴체인이 비면 없는 것이다.
실행: python3 -m unittest discover -s tests/cli

~/.prevue/toolchain 을 지웠거나 같은 설치를 다른 계정이 쓰면 prevue-env 만 남는다. 파일만 보던 판정은 없는 jar 로
서버를 띄워 JVM 이 "JavaFX 런타임 구성요소 누락"을 내며 죽었다(SDK 없는 맥 사람 확인 1회차). SDK와 실행기를
임시 플러그인 디렉터리에 옮겨 HOME 을 비운 채 친다 — 사용자의 ~/.prevue 와 이 체크아웃의 build/ 는 건드리지 않는다.
"""

import json
import os
import stat
import subprocess
import sys
import unittest

from test_server_records import free_port
from cli_source import copy_checkout, copy_client, sdk_argv
from launcher.call import Call, worker_argv
from test_plan import Case, P, fake_jdk, fake_sdk

PLUGIN = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "plugin"))
LAYOUTLIB, COMPILER, LIB = ".prevue/toolchain/layoutlib-1", ".prevue/toolchain/compiler-1", ".prevue/toolchain/lib-1"


def write_env(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        f.write('PREVUE_CP="$DIST/server/prevue.jar:$HOME/%s/a.jar"\n' % LIB)
        f.write('PREVUE_LAYOUTLIB="$HOME/%s"\nPREVUE_COMPILER="$HOME/%s"\nPREVUE_LIB="$HOME/%s"\n' % (LAYOUTLIB, COMPILER, LIB))
        f.write('PREVUE_BRIDGE="$DIST/server/prevue-bridge.jar"\n')


class Baked(Case):
    def setUp(self):
        super().setUp()
        self.plugin = os.path.join(self.tmp.name, "plugin")
        copy_client(self.plugin)
        self.tree = os.path.join(self.plugin, "runtime")
        self.assertTrue(os.access(os.path.join(self.plugin, "bin/prevue-mcp"), os.X_OK))
        self.assertFalse(os.path.exists(os.path.join(self.plugin, "bin/prevue")))
        self.assertFalse(os.path.exists(os.path.join(self.tree, "clients/cli")))
        write_env(os.path.join(self.plugin, "server", "prevue-env"))
        os.makedirs(os.path.join(self.plugin, "toolchain"))
        self.home = os.path.join(self.tmp.name, "home")
        os.makedirs(self.home)

    def prevue(self, name, arguments=None, **extra):
        env = {k: v for k, v in os.environ.items()
               if k not in ("PREVUE_PORT", "PREVUE_JDK", "CODEX_SANDBOX")}
        env.update(HOME=self.home, PREVUE_HOME=os.path.join(self.home, ".prevue"),
                   GRADLE_USER_HOME=os.path.join(self.home, ".gradle"), NO_OPEN="1", **extra)
        return self.answered(sdk_argv(name, arguments or {}, tree=self.tree), env)

    def prepared_start(self, launcher, **extra):
        request = worker_argv(Call(self.tmp.name, preparation=os.path.join(self.tmp.name, "prep")), "start",
                              {"classpath": "/dump.json", "noOpen": True}, str(free_port()))[-1]
        env = dict({k: v for k, v in os.environ.items() if k not in ("PREVUE_JDK", "CODEX_SANDBOX")}, HOME=self.home,
                   PREVUE_HOME=os.path.join(self.home, ".prevue"), NO_OPEN="1", **extra)
        return self.answered([sys.executable, os.path.join(launcher, "worker.py"), request], env)

    def answered(self, argv, env):
        p = subprocess.run(argv, cwd=self.tmp.name, env=env,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
        return p.returncode, json.loads(p.stdout.decode().strip().splitlines()[-1])

    def toolchain(self, *rels):
        for rel in rels:
            os.makedirs(os.path.join(self.home, rel), exist_ok=True)

    def file(self):
        r = self.repo(":app")
        gradlew = os.path.join(r.root, "gradlew")
        os.chmod(gradlew, os.stat(gradlew).st_mode | stat.S_IXUSR)
        return r.src(":app")

    def traced(self, path, body=""):
        """부르면 흔적 파일에 인자를 한 줄씩 남기는 실행 파일. 흔적 경로를 돌려준다."""
        trace = path + ".ran"
        if os.path.exists(trace):
            os.remove(trace)
        with open(path, "w") as f:
            f.write('#!/bin/sh\necho "$*" >> "%s"\n%s' % (trace, body))
        os.chmod(path, 0o755)
        return trace

    def test_start_says_setup_instead_of_launching_on_missing_jars(self):
        code, out = self.prepared_start(os.path.join(self.plugin, "runtime/launcher"))
        self.assertEqual((code, out["missing"]), (3, ["toolchain"]))
        self.assertFalse(os.path.exists(os.path.join(self.home, ".prevue", "servers")))

    def test_start_after_an_update_sends_a_missing_lib_bundle_to_setup_without_gradle(self):
        self.toolchain(LAYOUTLIB, COMPILER)
        gradle = self.traced(os.path.join(self.plugin, "toolchain", "gradlew"))
        code, out = self.prepared_start(os.path.join(self.plugin, "runtime/launcher"),
                                        PREVUE_JDK=fake_jdk(os.path.join(self.tmp.name, "jdk-start"), "21.0.12"))
        self.assertEqual((code, out["missing"]), (3, ["toolchain"]), out)
        self.assertEqual(out["nextCall"], {"tool": "setup", "arguments": {"background": True}})
        self.assertFalse(os.path.exists(gradle), "start 가 Gradle 을 불렀다")

    def setup_calls(self, *setup_args, body=""):
        jdk = fake_jdk(os.path.join(self.tmp.name, "jdk-setup%d" % len(os.listdir(self.tmp.name))), "21.0.12")
        trace = self.traced(os.path.join(self.plugin, "toolchain", "gradlew"), body)
        code, out = self.prevue("setup", {"offline": bool(setup_args)}, PREVUE_JDK=jdk)
        with open(trace) as f:
            return code, out, [line.split() for line in f.read().splitlines()]

    def test_setup_downloads_through_the_baked_toolchain_build_without_compiling(self):
        for args in ((), ("--offline",)):
            with self.subTest(setup=args):
                _, _, calls = self.setup_calls(*args)
                self.assertEqual(calls, [["-q", "syncToolchain", *args]])

    def test_setup_answers_ok_once_the_download_fills_the_toolchain(self):
        home = self.home
        code, out, _ = self.setup_calls(body="mkdir -p '%s/%s' '%s/%s' '%s/%s'\n" % (home, LAYOUTLIB, home, COMPILER, home, LIB))
        self.assertEqual((code, out["ok"], out["toolchain"], out["alreadyHad"]), (0, True, True, False), out)

    def offline_setup(self, gradle_says):
        code, out, _ = self.setup_calls("--offline", body="echo '%s' >&2\nexit 1\n" % gradle_says)
        return code, out

    def test_offline_setup_asks_for_a_download_only_when_the_cache_lacks_it(self):
        code, out = self.offline_setup("No cached version of org.jetbrains.kotlin:kotlin-stdlib:2.0.0 available for offline mode")
        self.assertEqual((code, out["missing"]), (1, ["toolchain"]), out)
        self.assertEqual(out["nextCall"], {"tool": "setup", "arguments": {"background": True}})

    def test_offline_setup_points_at_the_gradle_output_when_the_download_fails_for_another_reason(self):
        code, out = self.offline_setup("Could not resolve all files for configuration ':lib'")
        self.assertEqual(code, 1)
        self.assertNotIn("next", out)
        self.assertNotIn("missing", out)
        self.assertIn("Gradle output above", out["error"])

    def test_source_checkout_setup_bakes_from_source_then_runs_the_same_download(self):
        self.tree = copy_checkout(self.tmp.name)
        dist = os.path.join(self.tmp.name, "build", "plugin")
        os.makedirs(os.path.join(self.tmp.name, "tools"))
        bake = os.path.join(self.tmp.name, "tools", "bake-plugin.sh")
        with open(bake, "w") as f:
            f.write('echo "$*" >> "%s.ran"\nmkdir -p "$1/toolchain"\nprintf "#!/bin/sh\\necho \\"\\$*\\" >> %s/sync.ran\\n" > "$1/toolchain/gradlew"\n'
                    'chmod +x "$1/toolchain/gradlew"\n' % (bake, self.tmp.name))
        self.prevue("setup", {"offline": True}, PREVUE_JDK=fake_jdk(os.path.join(self.tmp.name, "jdk-dev"), "21.0.12"))
        with open(bake + ".ran") as f:
            self.assertEqual(f.read().split(), [dist])
        with open(os.path.join(self.tmp.name, "sync.ran")) as f:
            self.assertEqual(f.read().split(), ["-q", "syncToolchain", "--offline"])

    def test_source_checkout_start_serves_the_checkout_version_not_the_one_baked_at_setup(self):
        self.tree = copy_checkout(self.tmp.name)
        dist = os.path.join(self.tmp.name, "build", "plugin")
        write_env(os.path.join(dist, "server", "prevue-env"))
        with open(os.path.join(dist, "VERSION"), "w") as f:
            f.write("0.1.0\n")
        with open(os.path.join(self.plugin, "VERSION"), "w") as f:
            f.write("0.2.0\n")
        self.toolchain(LAYOUTLIB, COMPILER, LIB)
        self.prepared_start(os.path.join(self.tmp.name, "src/launcher"), PREVUE_JDK=fake_jdk(os.path.join(self.tmp.name, "jdk-version"), "21.0.12"))
        with open(os.path.join(dist, "VERSION")) as f:
            self.assertEqual(f.read(), "0.2.0\n")

    def test_doctor_counts_the_toolchain_by_its_directories_not_the_env_file(self):
        f = self.file()
        for present, missing in (((LAYOUTLIB, COMPILER), True), ((LIB,), False)):
            with self.subTest(present=present):
                self.toolchain(*present)
                _, out = self.prevue("doctor", {"file": f})
                self.assertEqual("toolchain" in out["missing"], missing)

    def test_show_answers_any_start_failure_that_left_no_server_as_start_gave_it(self):
        self.toolchain(LAYOUTLIB, COMPILER, LIB)
        r = self.repo(":app")
        os.chmod(os.path.join(r.root, "gradlew"), 0o755)
        path = P.dump_path(os.path.join(self.home, ".prevue", "projects"), r.root, ":app", "debug")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w") as f:
            json.dump({"schema": P.SCHEMA, "project": ":app", "variant": "debug", "resourceApkPath": r.apk(":app", "debug"),
                       "projectClassPath": [r.built(":app", "debug")], "classPath": ["a.jar"]}, f)
        code, out = self.prevue("show", {"target": r.src(":app")}, PREVUE_PORT=str(free_port()),
                                PREVUE_JDK=fake_jdk(os.path.join(self.tmp.name, "jdk-show"), "21.0.12"),
                                ANDROID_HOME=fake_sdk(os.path.join(self.tmp.name, "sdk")))
        self.assertEqual(code, 1, out)
        self.assertNotIn("missing", out)
        self.assertIn("for the server to run from", out["error"])

    def test_paths_keeps_every_lib_copy_a_plugin_install_points_at(self):
        installs = ((".claude", "0.22.1", "daemon/daemon/build", "lib-22222222"),
                    (".claude", "0.31.0", "server", "lib-31313131"),
                    (".codex", "0.20.1", "build", "lib-20202020"))
        for cfg, version, spot, name in installs:
            d = os.path.join(self.home, cfg, "plugins", "cache", "prevue", "prevue", version, spot)
            os.makedirs(d)
            with open(os.path.join(d, "prevue-env"), "w") as f:
                f.write('PREVUE_LIB="$HOME/.prevue/toolchain/%s"\n' % name)
        self.toolchain(LIB, ".prevue/toolchain/lib-22222222", ".prevue/toolchain/lib-31313131",
                       ".prevue/toolchain/lib-20202020", ".prevue/toolchain/lib-99999999")
        code, out = self.prevue("paths", CLAUDE_CONFIG_DIR="", CODEX_HOME="")
        got = {os.path.basename(c["path"]): c["usedBy"] for c in out["libCopies"]}
        self.assertEqual((code, got), (0, {"lib-1": ["this plugin"], "lib-22222222": ["installed plugin"], "lib-31313131": ["installed plugin"],
                                           "lib-20202020": ["installed plugin"], "lib-99999999": []}))


if __name__ == "__main__":
    unittest.main()
