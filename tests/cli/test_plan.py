"""cli/prevue_plan.py — CLI 의 판정. 가짜 저장소 트리를 임시 디렉터리에 짓고 본다. 실행: python3 -m unittest discover -s tests/cli

트리를 커밋하지 않고 짓는 이유: build/ 는 gitignore 이고, 판정이 보는 것은 대개 빈 디렉터리라 git 이 담지 못한다.
"""

import json
import os
from pathlib import Path
import random
import re
import socket
import sys
import tempfile
import time
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "plugin", "cli"))
import prevue_plan as P  # noqa: E402

FIXTURES = os.path.join(os.path.dirname(__file__), "fixtures")
GJ = "/jdk\t테스트"
PORT_SPAN = int(re.search(r"^PORT_SPAN=(\d+)", Path(P.SELF).read_text(), re.M)[1])


def quiet_port_base():
    """아무도 듣지 않는 100칸의 시작. 두 OS 의 임시 포트 대역(32768~) 아래에서 고른다."""
    for _ in range(50):
        base = random.randrange(20000, 32000, PORT_SPAN)
        held = []
        try:
            for port in range(base, base + PORT_SPAN):
                s = socket.socket()
                held.append(s)
                s.bind(("127.0.0.1", port))
            return base
        except OSError:
            continue
        finally:
            for s in held:
                s.close()
    return 20000


# 진짜 대역(8791~)을 쓰면 이 머신에 떠 있는 데몬에 따라 결과가 갈린다 — bin/prevue 를 치는 테스트는 모두 이 모듈을 거친다.
os.environ.setdefault("PREVUE_PORT_BASE", str(quiet_port_base()))
PORT_BASE = int(os.environ["PREVUE_PORT_BASE"])


def search_path(*first):
    """PATH 를 고정한다 — 응답의 next 머리가 PATH 의 prevue 에 따라 달라진다(test_caller). 원래 PATH 의 prevue 는 뺀다."""
    rest = [d for d in os.environ.get("PATH", "").split(os.pathsep) if d and not os.path.exists(os.path.join(d, "prevue"))]
    return os.pathsep.join([*first, *rest])


def installed_path():
    """이 체크아웃의 bin/prevue 가 PATH 의 prevue 다 — 설치본을 PATH 로 부르는 사용자와 같다."""
    return search_path(os.path.dirname(P.SELF))


def fixture(name):
    with open(os.path.join(FIXTURES, name), encoding="utf-8") as f:
        return f.read()


def fake_jdk(path, version=None):
    """실행 가능한 빈 bin/java 와, version 을 주면 그 JAVA_VERSION 을 적은 release. 데몬을 띄우지 않는 테스트용이다."""
    os.makedirs(os.path.join(path, "bin"))
    java = os.path.join(path, "bin", "java")
    open(java, "w").close()
    os.chmod(java, 0o755)
    if version is not None:
        with open(os.path.join(path, "release"), "w") as f:
            f.write('IMPLEMENTOR="test"\nJAVA_VERSION="%s"\n' % version)
    return path


def fake_sdk(path, platforms=("android-36",)):
    """platforms 마다 빈 android.jar 를 둔 Android SDK. platforms 가 비면 폴더만 있는 SDK 다."""
    os.makedirs(os.path.join(path, "platforms"))
    for p in platforms:
        os.makedirs(os.path.join(path, "platforms", p))
        open(os.path.join(path, "platforms", p, "android.jar"), "w").close()
    return path


class Repo:
    """가짜 저장소. 모듈 · 변형 디렉터리 · 리소스 APK · 컴파일 기록 · 덤프를 필요한 만큼 짓는다."""

    def __init__(self, root, modules):
        base = tempfile.mkdtemp(dir=root)   # 한 테스트가 저장소를 여럿 지어도 겹치지 않게
        self.root, self.projects = os.path.join(base, "repo"), os.path.join(base, "projects")
        os.makedirs(self.root)
        P.PROJECTS = self.projects
        open(os.path.join(self.root, "gradlew"), "w").close()
        with open(os.path.join(self.root, "settings.gradle.kts"), "w") as f:
            f.write("include(\n" + ",\n".join('    "%s"' % m for m in modules) + "\n)\n")
        for m in modules:
            d = P.module_dir(self.root, m)
            os.makedirs(os.path.join(d, "src", "main", "kotlin"), exist_ok=True)
            open(os.path.join(d, "build.gradle.kts"), "w").close()

    def src(self, module, name="Screen.kt"):
        p = os.path.join(P.module_dir(self.root, module), "src", "main", "kotlin", name)
        open(p, "w").close()
        return p

    def built(self, module, variant, when=None):
        """AGP 가 변형별로 남기는 디렉터리와 코틀린 플러그인의 컴파일 기록."""
        d = P.module_dir(self.root, module)
        os.makedirs(os.path.join(d, "build", "intermediates", "javac", variant), exist_ok=True)
        own = os.path.join(d, "build", "intermediates", "built_in_kotlinc", variant, "classes")
        os.makedirs(own, exist_ok=True)
        if when is not None:
            c = os.path.join(d, "build", "kotlin", "compile%sKotlin" % P._cap(variant), "cacheable")
            os.makedirs(c, exist_ok=True)
            open(os.path.join(c, "last-build.bin"), "w").close()
            os.utime(os.path.join(c, "last-build.bin"), (when, when))
        return own

    def apk(self, module, variant):
        d = os.path.join(P.module_dir(self.root, module), "build", "intermediates", "linked_resources_binary_format",
                         variant, "process%sResources" % P._cap(variant))
        os.makedirs(d, exist_ok=True)
        p = os.path.join(d, "linked-resources-binary-format-%s.ap_" % variant)
        open(p, "w").close()
        return p

    def dump(self, module, variant, schema=P.SCHEMA, own=None, apk="", **extra):
        path = P.dump_path(self.projects, self.root, module, variant)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        d = {"schema": schema, "project": module, "variant": variant, "resourceApkPath": apk,
             "projectClassPath": [own or self.built(module, variant)], "classPath": ["a.jar", "b.jar"]}
        d.update(extra)
        with open(path, "w") as f:
            json.dump(d, f)
        return path

    def plan(self, module, file="", variant="", toolchain=True):
        return P.plan(self.root, module, variant, file, toolchain, GJ, self.projects)


class Case(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.tmp.cleanup()

    def repo(self, *modules):
        return Repo(self.tmp.name, modules)


# ── 변형 규칙 ────────────────────────────────────────────────────────────────

class FlavorOrder(unittest.TestCase):
    """AS 규칙은 변형 이름이 아니라 플레이버 이름을 견준다."""

    def test_짧은_플레이버가_앞선다(self):
        # 이름 전체로 정렬하면 dev2Debug 가 먼저다('2' < 'D') — 이슈 #3
        names = ["dev2Debug", "dev3Debug", "dev7Debug", "devDebug", "devRelease"]
        self.assertEqual(P.pick(names), ("devDebug", "rule"))

    def test_차원마다_알파벳(self):
        names = ["prodFullDebug", "demoFullDebug", "demoBasicDebug", "prodBasicDebug"]
        self.assertEqual(P.pick(names)[0], "demoBasicDebug")

    def test_테스트_변형은_빠진다(self):
        self.assertEqual(P.pick(["devDebugUnitTest", "devDebugAndroidTest", "dev2Debug"])[0], "dev2Debug")

    def test_isDefault_가_규칙보다_앞선다(self):
        hint = {"flavors": ["dev3"], "buildType": "debug"}
        self.assertEqual(P.pick(["devDebug", "dev3Debug"], hint), ("dev3Debug", "isDefault"))


class Freshness(Case):
    def setUp(self):
        super().setUp()
        self.r = self.repo(":app")
        self.mod = P.module_dir(self.r.root, ":app")

    def test_가장_최근에_컴파일한_변형(self):
        now = time.time()
        self.r.built(":app", "dev2Debug", now - 86400 * 70)   # 두 달 넘게 묵었다
        self.r.built(":app", "devDebug", now - 3600)
        self.r.built(":app", "dev3Debug", now - 86400 * 60)
        name, at = P.pick_fresh(self.mod, ["dev2Debug", "dev3Debug", "devDebug"])
        self.assertEqual(name, "devDebug")
        self.assertAlmostEqual(at, now - 3600, delta=1)

    def test_release_는_최신이어도_고르지_않는다(self):
        self.r.built(":app", "devRelease", time.time())
        self.assertEqual(P.pick_fresh(self.mod, ["devRelease"]), (None, None))


class KmpVariant(Case):
    """KMP 의 Android 라이브러리 플러그인은 변형이 androidMain 하나뿐이고 태스크 이름도 다르다(D-108)."""

    def kmp_built(self, module, task, when):
        c = os.path.join(P.module_dir(self.r.root, module), "build", "kotlin", task, "cacheable")
        os.makedirs(c, exist_ok=True)
        open(os.path.join(c, "last-build.bin"), "w").close()
        os.utime(os.path.join(c, "last-build.bin"), (when, when))

    def setUp(self):
        super().setUp()
        self.r = self.repo(":app", ":shared")

    def test_새_플러그인의_컴파일_기록(self):
        self.kmp_built(":shared", "compileAndroidMain", time.time())
        self.assertEqual(P.pick_fresh(P.module_dir(self.r.root, ":shared"), ["androidMain"])[0], "androidMain")

    def test_옛_조합의_컴파일_기록(self):
        self.kmp_built(":shared", "compileDebugKotlinAndroid", time.time())
        self.assertEqual(P.pick_fresh(P.module_dir(self.r.root, ":shared"), ["debug", "release"])[0], "debug")

    def test_앱_덤프가_담으면_자기_덤프_없이_준비됨(self):
        d = P.module_dir(self.r.root, ":shared")
        jar = os.path.join(d, "build", "intermediates", "runtime_library_classes_jar", "androidMain", "classes.jar")
        os.makedirs(os.path.dirname(jar))
        open(jar, "w").close()
        self.kmp_built(":shared", "compileAndroidMain", time.time())
        self.r.built(":app", "debug", time.time())
        apk = self.r.apk(":app", "debug")
        self.r.dump(":app", "debug", apk=apk, classPath=[jar], compileClassPath=["c.jar"])
        out, rc = self.r.plan(":shared", file=self.r.src(":shared"))
        self.assertEqual((out["variant"], out.get("host")), ("androidMain", ":app"))
        self.assertNotIn("choose", out)


# ── 관찰 ────────────────────────────────────────────────────────────────────

class Observe(Case):
    def test_모듈은_가장_가까운_빌드_파일(self):
        r = self.repo(":app", ":feature:foryou:impl")
        self.assertEqual(P.module_of(r.root, r.src(":feature:foryou:impl")), ":feature:foryou:impl")

    def test_projectDir_을_옮긴_모듈은_덤프의_moduleDirs_로_찾는다(self):
        r = self.repo(":app")
        widgets = os.path.join(r.root, "core", "design", "widgets")
        src = os.path.join(widgets, "src", "main", "kotlin", "Card.kt")
        os.makedirs(os.path.dirname(src))
        open(os.path.join(widgets, "build.gradle.kts"), "w").close()
        open(src, "w").close()
        self.assertEqual(P.module_of(r.root, src), ":core:design:widgets")
        r.dump(":app", "debug", moduleDirs={":": r.root, ":app": P.module_dir(r.root, ":app"), ":widgets": widgets})
        self.assertEqual(P.module_of(r.root, src), ":widgets")
        self.assertEqual(P.module_dir(r.root, ":widgets"), widgets)
        self.assertEqual(P.settings_modules(r.root), [":app", ":widgets"])

    def test_경로와_디렉터리_이름이_다른_모듈도_덤프의_moduleDirs_로_찾는다(self):
        r = self.repo(":app")
        widgets = os.path.join(r.root, "core", "design", "widgets")
        app_out = os.path.join(P.module_dir(r.root, ":app"), "build", "intermediates", "classes")
        widgets_out = os.path.join(widgets, "build", "intermediates", "classes")
        self.assertEqual(P.build_files(r.root, ":design-widgets")[:2], ["design-widgets/build.gradle.kts", "design-widgets/build.gradle"])
        r.dump(":app", "debug", projectClassPath=[app_out, widgets_out],
               moduleDirs={":": r.root, ":app": P.module_dir(r.root, ":app"), ":design-widgets": widgets,
                           ":widgets": os.path.join(r.root, "widgets")})
        projects_dir = os.path.join(r.projects, P.repo_key(r.root))
        self.assertEqual(P.build_files(r.root, ":design-widgets")[:2],
                         ["core/design/widgets/build.gradle.kts", "core/design/widgets/build.gradle"])
        self.assertEqual(P._app_holds(projects_dir, ":design-widgets"), {":app": True})
        self.assertEqual(P._app_holds(projects_dir, ":widgets"), {":app": False})

    def test_저장소_루트의_빌드_파일은_모듈이_아니다(self):
        r = self.repo(":app")
        open(os.path.join(r.root, "build.gradle.kts"), "w").close()
        os.makedirs(os.path.join(r.root, "gradle"))
        self.assertIsNone(P.module_of(r.root, os.path.join(r.root, "gradle")))

    def test_settings_의_여러_줄_include(self):
        r = self.repo(":app", ":core:ui", ":app")
        self.assertEqual(P.settings_modules(r.root), [":app", ":core:ui"])

    def test_settings_의_콜론_없는_include(self):
        # 앱은 콜론 없이 include 하고, include 밖에는 태스크 경로 문자열이 있다
        r = self.repo(":app")
        with open(os.path.join(r.root, "settings.gradle.kts"), "w") as f:
            f.write('includeBuild("build-logic")\ninclude("app")\ninclude(":core:ui")\n'
                    'gradle.startParameter.excludedTaskNames.addAll(listOf(":build-logic:convention:testClasses"))\n')
        self.assertEqual(P.settings_modules(r.root), [":app", ":core:ui"])

    def test_settings_gradle_의_괄호_없는_include(self):
        r = self.repo(":app")
        os.remove(os.path.join(r.root, "settings.gradle.kts"))
        with open(os.path.join(r.root, "settings.gradle"), "w") as f:
            f.write("include ':app',\n        'core:ui'\n// include ':old'\n/* include ':older' */\n")
        self.assertEqual(P.settings_modules(r.root), [":app", ":core:ui"])

    def test_리소스_APK는_디스크에_있는_곳만(self):
        r = self.repo(":app", ":core:ui")
        p = r.apk(":app", "demoDebug")
        self.assertEqual(P.resource_apks(r.root), [{"module": ":app", "variant": "demoDebug", "path": p}])


# ── 덤프 유효성 ──────────────────────────────────────────────────────────────

class DumpValidity(Case):
    def test_clean_뒤_산출물이_사라졌다(self):
        # 덤프는 남고 가리키는 것만 사라진다 — 그대로 start 하면 JVM 이 "모듈명을 정할 수 없다"로 죽는다
        r = self.repo(":app")
        self.assertIn("are gone", P.dump_why(r.dump(":app", "debug", own=os.path.join(r.root, "app", "build", "gone"))))

    def test_지문_뒤에_빌드_파일이_바뀌면_낡았다(self):
        # 이슈 #152 — 모듈을 개명해도 옛 build/ 가 남아 산출물 검사로는 못 잡는다. settings 가 바뀐 것으로 잡는다
        r = self.repo(":app")
        p = r.dump(":app", "debug")
        P.stamp_build_files(p, r.root)
        self.assertIsNone(P.dump_why(p))
        with open(os.path.join(r.root, "settings.gradle.kts"), "a") as f:
            f.write('include(":feature")\n')
        self.assertIn("settings.gradle.kts", P.dump_why(p))

    def test_새로_생긴_빌드_파일도_바뀐_것이다(self):
        r = self.repo(":app")
        p = r.dump(":app", "debug")
        P.stamp_build_files(p, r.root)
        os.makedirs(os.path.join(r.root, "gradle"))
        open(os.path.join(r.root, "gradle", "libs.versions.toml"), "w").close()
        self.assertIn("gradle/libs.versions.toml", P.dump_why(p))

    def test_내용이_같으면_mtime_만_새것이어도_멀쩡하다(self):
        # 브랜치를 갔다 오면 체크아웃이 파일을 다시 써 mtime 만 새것이 된다 — 헛 warmup 을 부르지 않는다
        r = self.repo(":app")
        p = r.dump(":app", "debug")
        P.stamp_build_files(p, r.root)
        later = time.time() + 60
        os.utime(os.path.join(r.root, "settings.gradle.kts"), (later, later))
        self.assertIsNone(P.dump_why(p))

    def test_Gradle_이_도는_동안_바뀐_빌드_파일은_지문을_비워_둔다(self):
        # Gradle 이 옛 settings 로 뜬 덤프에 새 settings 의 지문을 적으면 낡은 덤프가 준비됨이 된다
        r = self.repo(":app")
        p = r.dump(":app", "debug")
        since = time.time() - 30
        P.stamp_build_files(p, r.root, since)
        self.assertIn("settings.gradle.kts", P.dump_why(p))

    def test_지문_없는_옛_덤프는_mtime_으로_본다(self):
        r = self.repo(":app")
        p = r.dump(":app", "debug")
        self.assertIsNone(P.dump_why(p))
        later = time.time() + 60
        os.utime(os.path.join(r.root, "app", "build.gradle.kts"), (later, later))
        self.assertIn("app/build.gradle.kts", P.dump_why(p))

    def test_낡은_덤프는_plan_이_warmup_으로_보낸다(self):
        r = self.repo(":app")
        p = r.dump(":app", "debug")
        P.stamp_build_files(p, r.root)
        with open(os.path.join(r.root, "settings.gradle.kts"), "a") as f:
            f.write("// 개명\n")
        out, rc = r.plan(":app", variant="debug")
        self.assertEqual(rc, 1)
        self.assertIsNone(out["classpath"])
        self.assertEqual(out["dumpOutdated"], p)
        self.assertIn("build files changed", out["why"])
        self.assertTrue(out["next"].startswith("prevue warmup"))


# ── plan ────────────────────────────────────────────────────────────────────

class Plan(Case):
    def test_앱_모듈은_덤프가_있으면_준비됨(self):
        r = self.repo(":app")
        f = r.src(":app")
        r.apk(":app", "debug")
        dump = r.dump(":app", "debug", apk="x.ap_")
        out, rc = r.plan(":app", f)
        self.assertEqual(rc, 0)
        self.assertEqual(out["variantChosenBy"], "rule")
        self.assertEqual(out["next"], "prevue start --classpath %s --show %s" % (dump, f))

    def test_덤프가_없으면_warmup(self):
        r = self.repo(":app")
        f = r.src(":app")
        r.built(":app", "debug")
        out, rc = r.plan(":app", f)
        self.assertEqual((rc, out["need"], out["classpath"]), (1, "setup", None))
        self.assertEqual(out["next"], "prevue warmup " + f + " --background")

    def test_툴체인이_없으면_준비되지_않았다(self):
        r = self.repo(":app")
        r.apk(":app", "debug")
        r.dump(":app", "debug", apk="x.ap_")
        self.assertEqual(r.plan(":app", toolchain=False)[1], 1)

    def test_최근에_구운_변형을_고른다(self):
        r = self.repo(":app")
        now = time.time()
        r.built(":app", "dev2Debug", now - 86400)
        r.built(":app", "devDebug", now - 60)
        out, _ = r.plan(":app")
        self.assertEqual((out["variant"], out["variantChosenBy"]), ("devDebug", "fresh"))
        self.assertIn("variantBuiltAt", out)

    def test_라이브러리_모듈은_리소스를_하나뿐인_앱에서_빌린다(self):
        r = self.repo(":app", ":core:ui")
        r.built(":core:ui", "debug")
        r.apk(":app", "debug")
        lib = r.dump(":core:ui", "debug")
        app = r.dump(":app", "debug", apk="x.ap_")
        out, rc = r.plan(":core:ui")
        self.assertEqual(rc, 0)
        self.assertEqual((out["resourcesFrom"], out["moduleHasResourceApk"]), (":app", False))
        self.assertEqual(out["next"], "prevue start --classpath %s --resources-from %s" % (lib, app))

    def test_리소스_후보가_여럿이면_묻는다(self):
        r = self.repo(":app", ":wear", ":core:ui")
        r.built(":core:ui", "debug")
        r.apk(":app", "debug")
        r.apk(":wear", "debug")
        out, rc = r.plan(":core:ui")
        self.assertEqual((rc, out["choose"]), (2, ["resourcesFrom"]))
        self.assertIn("--resources-from <:app|:wear>", out["next"])

    def app_dump(self, r, app, *holds):
        """앱 덤프. 클래스패스에 담은 모듈들의 산출물을 싣는다(nowinandroid :app 은 feature 모듈을 담고 catalog 는 안 담는다)."""
        cp = [r.built(app, "debug")] + [r.built(m, "debug") for m in holds]
        return r.dump(app, "debug", apk="x.ap_", projectClassPath=cp, classPath=cp + ["a.jar"])

    # 앱 데몬이 떠 있으면 그 앱이 담은 모듈은 덤프 없이 그린다(doctor 의 hosted). 데몬이 내려가 있어도 같은 앱 덤프로 띄운다 —
    # 여태는 이 모듈의 덤프를 요구해 승인 한 번과 Gradle 두 번(이 모듈 · 앱 다시)을 치렀다.
    def test_앱_덤프가_담은_모듈은_자기_덤프_없이_띄운다(self):
        r = self.repo(":app", ":core:ui")
        f = r.src(":core:ui")
        r.apk(":app", "debug")
        app = self.app_dump(r, ":app", ":core:ui")
        out, rc = r.plan(":core:ui", f)
        self.assertEqual((rc, out["classpath"], out["host"], out["hostChosenBy"]), (0, app, ":app", "only"))
        self.assertEqual(out["next"], "prevue start --classpath %s --show %s" % (app, f))
        self.assertNotIn("resourcesFrom", out)
        h, _ = P.doctor(out, rc, False, "", f, "", False, "", False, {"HOME": self.tmp.name})
        self.assertEqual((h["missing"], P.autostart(h)), (["daemon"], ["--classpath", app]))   # show 가 스스로 띄운다

    def test_자기_덤프가_있으면_그것으로_띄운다(self):
        r = self.repo(":app", ":core:ui")
        r.apk(":app", "debug")
        app = self.app_dump(r, ":app", ":core:ui")
        lib = r.dump(":core:ui", "debug")
        out, rc = r.plan(":core:ui")
        self.assertEqual((rc, out["classpath"], out["resourcesFrom"]), (0, lib, ":app"))
        self.assertNotIn("host", out)
        self.assertTrue(out["next"].endswith("--resources-from %s" % app))

    def test_앱_덤프가_안_담으면_warmup(self):
        r = self.repo(":app", ":core:ui")
        r.built(":core:ui", "debug")
        r.apk(":app", "debug")
        self.app_dump(r, ":app")
        out, rc = r.plan(":core:ui")
        self.assertEqual((rc, out["need"], out["classpath"]), (1, "setup", None))
        self.assertEqual(out["next"], "prevue warmup --module :core:ui --resources-from :app --project " + r.root + " --background")

    def test_담은_산출물이_사라졌으면_warmup(self):
        # 그 모듈만 clean 했다 — 앱 덤프가 가리키는 jar 가 없으면 첫 렌더가 ClassNotFound 로 죽는다
        r = self.repo(":app", ":core:ui")
        r.apk(":app", "debug")
        self.app_dump(r, ":app", ":core:ui")
        os.rename(os.path.join(r.root, "core", "ui", "build"), os.path.join(self.tmp.name, "gone"))
        out, rc = r.plan(":core:ui")
        self.assertEqual((rc, out["classpath"]), (1, None))

    def test_앱_덤프로_띄우면_다른_변형의_덤프는_알리지_않는다(self):
        r = self.repo(":app", ":core:ui")
        r.apk(":app", "debug")
        self.app_dump(r, ":app", ":core:ui")
        r.dump(":core:ui", "prodDebug")
        out, rc = r.plan(":core:ui")
        self.assertEqual((rc, out["host"]), (0, ":app"))
        self.assertNotIn("variantChanged", out)

    def test_이_모듈을_담은_앱이_하나면_묻지_않는다(self):
        r = self.repo(":app", ":catalog", ":feature")
        r.apk(":app", "debug")
        r.apk(":catalog", "debug")
        app = self.app_dump(r, ":app", ":feature")
        self.app_dump(r, ":catalog")
        r.dump(":feature", "debug")
        out, rc = r.plan(":feature")
        self.assertEqual((rc, out["resourcesFrom"], out["resourcesFromBy"]), (0, ":app", "contains"))
        self.assertTrue(out["next"].endswith("--resources-from %s" % app))

    def test_두_앱이_다_담으면_묻는다(self):
        r = self.repo(":app", ":catalog", ":core:ui")
        r.apk(":app", "debug")
        r.apk(":catalog", "debug")
        self.app_dump(r, ":app", ":core:ui")
        self.app_dump(r, ":catalog", ":core:ui")
        r.dump(":core:ui", "debug")
        out, rc = r.plan(":core:ui")
        self.assertEqual((rc, out["choose"]), (2, ["resourcesFrom"]))
        self.assertIn("--resources-from <:app|:catalog>", out["next"])

    def test_덤프가_없는_앱은_빼지_않는다(self):
        r = self.repo(":app", ":wear", ":feature")
        r.apk(":app", "debug")
        r.apk(":wear", "debug")
        self.app_dump(r, ":app", ":feature")   # :wear 는 덤프가 없어 담는지 모른다
        r.dump(":feature", "debug")
        out, rc = r.plan(":feature")
        self.assertIn("--resources-from <:app|:wear>", out["next"])

    def test_어느_앱도_안_담으면_좁히지_않는다(self):
        r = self.repo(":app", ":catalog", ":feature")
        r.apk(":app", "debug")
        r.apk(":catalog", "debug")
        self.app_dump(r, ":app")
        self.app_dump(r, ":catalog")
        r.dump(":feature", "debug")
        out, rc = r.plan(":feature")
        self.assertIn("--resources-from <:app|:catalog>", out["next"])

    def test_고른_것을_기억해_다시_묻지_않는다(self):
        r = self.repo(":app", ":catalog", ":core:ui")
        r.apk(":app", "debug")
        r.apk(":catalog", "debug")
        app = self.app_dump(r, ":app", ":core:ui")
        self.app_dump(r, ":catalog", ":core:ui")
        lib = r.dump(":core:ui", "debug")
        self.assertEqual(P.warmup_resources(r.root, ":core:ui", "debug", lib, ":app")[0], ":app")
        out, rc = r.plan(":core:ui")
        self.assertEqual((rc, out["resourcesFrom"], out["resourcesFromBy"]), (0, ":app", "remembered"))
        self.assertTrue(out["next"].endswith("--resources-from %s" % app))

    def test_기억한_것이_후보에서_빠지면_다시_묻는다(self):
        r = self.repo(":app", ":catalog", ":wear", ":core:ui")
        r.apk(":catalog", "debug")
        r.apk(":wear", "debug")
        lib = r.dump(":core:ui", "debug")
        P.remember(os.path.dirname(lib), ":core:ui", ":app")   # :app 의 APK가 사라졌다(clean)
        out, rc = r.plan(":core:ui")
        self.assertEqual(rc, 2)

    def test_debug_계열이_없으면_묻는다(self):
        r = self.repo(":app")
        r.built(":app", "devRelease")
        out, rc = r.plan(":app")
        self.assertEqual((rc, out["choose"]), (2, ["variant"]))
        self.assertIn("--variant <devRelease>", out["next"])

    def test_안_빌드된_모듈은_다른_모듈에서_이름을_본다(self):
        r = self.repo(":app", ":core:ui")
        r.built(":app", "demoDebug")
        out, _ = r.plan(":core:ui")
        self.assertEqual((out["variant"], out["variantsObservedFrom"]), ("demoDebug", ":app"))

    def test_아무것도_없으면_debug_로_둔다(self):
        r = self.repo(":app")
        out, _ = r.plan(":app")
        self.assertEqual((out["variant"], out["variantChosenBy"]), ("debug", "assumed"))

    def test_관찰이_없으면_덤프가_적어_둔_isDefault(self):
        r = self.repo(":app", ":core:ui")
        r.dump(":app", "devDebug", variantsKnown=["devDebug", "dev3Debug"], defaultHint={"flavors": ["dev3"], "buildType": "debug"})
        for d in ("javac", "built_in_kotlinc"):   # 덤프만 남기고 산출물 디렉터리는 없다 — clean 한 저장소
            os.rename(os.path.join(r.root, "app", "build", "intermediates", d), os.path.join(self.tmp.name, d))
        out, _ = r.plan(":core:ui")
        self.assertEqual((out["variant"], out["variantChosenBy"]), ("dev3Debug", "isDefault"))
        self.assertEqual(out["variantsKnown"], ["dev3Debug", "devDebug"])

    def test_다른_변형의_덤프만_있으면_알린다(self):
        r = self.repo(":app")
        r.built(":app", "devDebug", time.time())
        r.dump(":app", "dev2Debug")
        out, _ = r.plan(":app")
        self.assertEqual(out["variantChanged"], {"from": ["dev2Debug"]})

    def test_못_쓰는_덤프는_이유를_싣는다(self):
        r = self.repo(":app")
        r.apk(":app", "debug")
        p = r.dump(":app", "debug", schema=1, apk="x.ap_")
        out, rc = r.plan(":app")
        self.assertEqual((rc, out["dumpOutdated"]), (1, p))
        self.assertIn("old schema", out["why"])

    def test_모듈을_못_정하면_include_목록(self):
        r = self.repo(":app")
        os.makedirs(os.path.join(r.root, "gradle"))
        f = os.path.join(r.root, "gradle", "libs.versions.toml")
        open(f, "w").close()
        m, err = P.locate_module(r.root, f)
        self.assertIsNone(m)
        self.assertEqual(err["modules"], [":app"])
        err = P.locate_module(r.root, "", for_warmup=True)[1]
        self.assertEqual(err["choose"], ["module"])
        self.assertEqual((err["ask"], err["options"]), (P.say("choose-module"), err["modules"]))
        self.assertEqual(err["next"], "prevue warmup --project %s --module <%s> --background" % (r.root, "|".join(err["modules"])))


# ── doctor ──────────────────────────────────────────────────────────────────

class Doctor(Case):
    def ready_plan(self):
        r = self.repo(":app")
        f = r.src(":app")
        r.apk(":app", "debug")
        r.dump(":app", "debug", apk="x.ap_")
        return r.plan(":app", f), f

    def doctor(self, plan, f, alive=False, dmod="", blocked=False, unbaked=False, env=None, dmods=(), dstale=(), nojdk="",
               jdkver="", nosdk=""):
        (out, rc) = plan
        return P.doctor(out, rc, alive, "http://127.0.0.1:8800/" if alive or blocked else "", f, dmod, blocked, "막혔다",
                        unbaked, env or {"HOME": self.tmp.name}, dmods, dstale, nojdk, jdkver, nosdk)

    def test_리소스가_낡은_데몬이면_다시_뜨라고_묻는다(self):
        plan, f = self.ready_plan()
        out, rc = self.doctor(plan, f, alive=True, dmod=":app", dstale=["resources"])
        self.assertEqual((rc, out["ok"], out["missing"], out["next"]), (1, False, ["dump"], "prevue warmup " + f + " --background"))
        self.assertEqual(out["ask"], P.say("dump-resources") + " " + P.say("proceed"))

    def test_앱_데몬이_그리는_모듈도_리소스가_낡으면_제공자와_함께_뜬다(self):
        r = self.repo(":app", ":core:ui")
        f = r.src(":core:ui")
        r.built(":core:ui", "debug")
        r.apk(":app", "debug")
        out, _ = self.doctor(r.plan(":core:ui", f), f, alive=True, dmod=":app", dmods=(":core:ui", ":app"), dstale=["resources"])
        self.assertEqual((out["missing"], out["next"]), (["dump"], "prevue warmup %s --resources-from :app --background" % f))

    def test_빌드_파일이_낡은_데몬은_설정이_바뀌었다고_묻는다(self):
        plan, f = self.ready_plan()
        out, _ = self.doctor(plan, f, alive=True, dmod=":app", dstale=["build-files"])
        self.assertEqual((out["missing"], out["ask"]), (["dump"], P.say("dump-changed") + " " + P.say("proceed")))

    def test_다른_모듈을_그리는_데몬의_낡음은_이_파일과_무관하다(self):
        plan, f = self.ready_plan()
        out, _ = self.doctor(plan, f, alive=True, dmod=":core:ui", dstale=["resources"])
        self.assertEqual(out["missing"], ["daemon"])

    def test_툴체인도_없으면_then_이_다시_뜨기다(self):
        plan, f = self.ready_plan()
        out, _ = self.doctor((dict(plan[0], toolchain=False), plan[1]), f, alive=True, dmod=":app", dstale=["resources"])
        self.assertEqual((out["missing"], out["next"], out["then"]), (["toolchain", "dump"], "prevue setup --background", "prevue warmup " + f + " --background"))

    def test_낡음을_쥔_데몬은_변형이_달라도_warmup_이_내린다(self):
        st = json.dumps({"module": ":app", "modules": [":core:ui", ":app"], "variant": "demoDebug", "root": "/r",
                         "stale": {"resources": {}}})
        fresh = json.dumps({"module": ":app", "modules": [":core:ui", ":app"], "variant": "demoDebug", "root": "/r"})
        self.assertEqual(P.warmup_daemons(["8801\t" + st], ":core:ui", "debug", "/r")[0], ["8801"])
        self.assertEqual(P.warmup_daemons(["8801\t" + fresh], ":core:ui", "debug", "/r")[0], [])

    def test_데몬까지_있으면_show(self):
        plan, f = self.ready_plan()
        out, rc = self.doctor(plan, f, alive=True, dmod=":app")
        self.assertEqual((rc, out["missing"], out["next"]), (0, [], "prevue show " + f))

    def test_데몬만_없으면_show(self):
        plan, f = self.ready_plan()
        out, rc = self.doctor(plan, f)
        self.assertEqual((rc, out["missing"], out["next"]), (1, ["daemon"], "prevue show " + f))

    def test_java_가_없으면_띄우지_않고_JDK_를_말한다(self):
        plan, f = self.ready_plan()
        out, rc = self.doctor(plan, f, nojdk="/Applications/Android Studio.app/Contents/jbr/Contents/Home")
        self.assertEqual((rc, out["missing"], out["next"]), (1, ["jdk", "daemon"], "prevue doctor " + f))
        self.assertEqual(out["tell"], P.runtime_tell({"jdk": "/Applications/Android Studio.app/Contents/jbr/Contents/Home"}))
        self.assertIsNone(P.autostart(out))

    def test_java_가_없으면_덤프_승인보다_먼저_말한다(self):
        r = self.repo(":app")
        f = r.src(":app")
        r.built(":app", "debug")
        out, _ = self.doctor(r.plan(":app", f, toolchain=False), f, nojdk="/nope")
        self.assertEqual((out["missing"], out["next"]), (["jdk", "toolchain", "dump", "daemon"], "prevue doctor " + f))
        self.assertEqual((out["tell"], "ask" in out, "then" in out), (P.runtime_tell({"jdk": "/nope"}), False, False))

    def test_저장소를_못_찾은_이유가_java_보다_먼저다(self):
        out, _ = P.doctor({"ok": False, "error": "gradlew not found"}, 2, False, "", "/x/A.kt", "", False, "", False,
                          {"HOME": self.tmp.name}, nojdk="/nope")
        self.assertNotIn("jdk", out["missing"])
        self.assertNotIn("tell", out)

    def test_java_가_21_미만이면_없는_것과_같이_말하고_찾은_버전을_싣는다(self):
        plan, f = self.ready_plan()
        out, rc = self.doctor(plan, f, nojdk="/jdk17", jdkver="17")
        self.assertEqual((rc, out["missing"], out["jdk"], out["jdkVersion"]), (1, ["jdk", "daemon"], "/jdk17", "17"))
        self.assertEqual(out["tell"], P.runtime_tell({"jdk": "/jdk17", "jdkVersion": "17"}))

    # 지킬 것: 고를 것이 남아도 java 가 먼저다 — 종료 2 는 ask · options 를 약속하는데, jdk 갈래는 tell 만 싣는다
    def test_고를_것이_남아도_java_가_없으면_고르기를_묻지_않고_1(self):
        r = self.repo(":app")
        r.built(":app", "devRelease")
        out, rc = self.doctor(r.plan(":app"), "", nojdk="/nope")
        self.assertEqual((rc, out["missing"][0]), (1, "jdk"))
        self.assertFalse({"need", "choose", "ask", "options"} & set(out))
        self.assertEqual(out["tell"], P.runtime_tell({"jdk": "/nope"}))

    # 지킬 것: 데몬이 떠 있는데 이 셸이 못 닿으면 JDK 탓이 아니다 — missing 첫 자리가 next · tell 과 같은 network 여야 한다
    def test_닿지_못하는_데몬은_java_를_찾지_않는다(self):
        plan, f = self.ready_plan()
        out, rc = self.doctor(plan, f, blocked=True, nojdk="/nope")
        self.assertEqual((rc, out["missing"]), (1, ["network"]))
        self.assertEqual(out["tell"], P.say("network"))

    def test_start_가_멈출_때_error_는_사실만_말한다(self):
        none, old = P.runtime_missing("/nope"), P.runtime_missing("/jdk17", "17")
        self.assertEqual((none["error"], "jdkVersion" in none), ("No java at /nope/bin/java", False))
        self.assertEqual((old["error"], old["jdkVersion"]), ("Java 17 at /jdk17 — the daemon needs 21 or later", "17"))
        for out in (none, old):
            self.assertEqual((out["ok"], out["missing"]), (False, ["jdk"]))
            self.assertNotIn("PREVUE_JDK", out["error"])
            self.assertIn("PREVUE_JDK", out["tell"])

    def test_떠_있는_데몬은_java_를_다시_찾지_않는다(self):
        plan, f = self.ready_plan()
        out, rc = self.doctor(plan, f, alive=True, dmod=":app", nojdk="/nope")
        self.assertEqual((rc, out["missing"]), (0, []))
        self.assertNotIn("tell", out)

    def test_SDK_가_없으면_덤프_승인보다_먼저_말한다(self):
        r = self.repo(":app")
        f = r.src(":app")
        r.built(":app", "debug")
        out, rc = self.doctor(r.plan(":app", f, toolchain=False), f, nosdk="/sdk")
        self.assertEqual((rc, out["missing"], out["sdk"], out["next"]),
                         (1, ["sdk", "toolchain", "dump", "daemon"], "/sdk", "prevue doctor " + f))
        self.assertEqual((out["tell"], "ask" in out, "then" in out), (P.runtime_tell({"sdk": "/sdk"}), False, False))

    # 지킬 것: 둘 다 없으면 한 번에 말한다 — java 만 깔고 다시 물었을 때 SDK 로 또 막히면 대화가 두 번 끊긴다
    def test_java_와_SDK_가_다_없으면_한_tell_에_둘_다(self):
        plan, f = self.ready_plan()
        out, _ = self.doctor(plan, f, nojdk="/jdk17", jdkver="17", nosdk="/sdk")
        self.assertEqual(out["missing"], ["jdk", "sdk", "daemon"])
        self.assertEqual(out["tell"], " ".join((P.jdk_tell("/jdk17", "17"), P.say("sdk", sdk="/sdk"), P.say("again"))))
        self.assertEqual(out["tell"].count("ask me again"), 1)

    def test_고를_것이_남아도_SDK_가_없으면_고르기를_묻지_않고_1(self):
        r = self.repo(":app")
        r.built(":app", "devRelease")
        out, rc = self.doctor(r.plan(":app"), "", nosdk="/sdk")
        self.assertEqual((rc, out["missing"][0]), (1, "sdk"))
        self.assertFalse({"need", "choose", "ask", "options"} & set(out))

    def test_떠_있거나_닿지_못하는_데몬은_SDK_를_찾지_않는다(self):
        plan, f = self.ready_plan()
        out, rc = self.doctor(plan, f, alive=True, dmod=":app", nosdk="/sdk")
        self.assertEqual((rc, out["missing"]), (0, []))
        out, _ = self.doctor(plan, f, blocked=True, nosdk="/sdk")
        self.assertEqual(out["missing"], ["network"])

    def test_저장소를_못_찾은_이유가_SDK_보다_먼저다(self):
        out, _ = P.doctor({"ok": False, "error": "gradlew not found"}, 2, False, "", "/x/A.kt", "", False, "", False,
                          {"HOME": self.tmp.name}, nosdk="/sdk")
        self.assertNotIn("sdk", out["missing"])

    def test_start_가_SDK_로_멈출_때(self):
        only = P.runtime_missing("", "", "/sdk")
        self.assertEqual((only["missing"], only["error"], "jdk" in only),
                         (["sdk"], "No Android SDK platform at /sdk/platforms/*/android.jar", False))
        self.assertEqual(only["tell"], P.runtime_tell({"sdk": "/sdk"}))
        both = P.runtime_missing("/nope", "", "/sdk")
        self.assertEqual(both["missing"], ["jdk", "sdk"])
        self.assertIn("ANDROID_HOME", both["tell"])
        self.assertIn("PREVUE_JDK", both["tell"])

    def test_다른_모듈을_그리는_데몬은_없는_것(self):
        plan, f = self.ready_plan()
        out, _ = self.doctor(plan, f, alive=True, dmod=":core:ui")
        self.assertEqual((out["missing"], out["daemon"]), (["daemon"], False))

    def test_같은_앱의_모듈은_덤프가_없어도_그_데몬이_그린다(self):
        r = self.repo(":app", ":core:ui")
        f = r.src(":core:ui")
        r.built(":core:ui", "debug")
        out, rc = self.doctor(r.plan(":core:ui", f), f, alive=True, dmod=":app", dmods=(":core:ui", ":app"))
        self.assertEqual((rc, out["missing"], out["next"], out["daemon"]), (0, [], "prevue show " + f, True))
        self.assertNotIn("daemonModule", out)

    def test_앱에_없는_모듈은_새_자리에_띄운다(self):
        plan, f = self.ready_plan()
        out, _ = self.doctor(plan, f, alive=True, dmod=":feature:x", dmods=(":feature:x", ":demo"))
        self.assertEqual((out["missing"], out["next"]), (["daemon"], "prevue show " + f))
        self.assertNotIn("daemonModule", out)

    def test_툴체인과_덤프가_없으면_한_번에(self):
        r = self.repo(":app")
        f = r.src(":app")
        r.built(":app", "debug")
        out, rc = self.doctor(r.plan(":app", f, toolchain=False), f)
        self.assertEqual((rc, out["missing"]), (1, ["toolchain", "dump", "daemon"]))
        self.assertEqual((out["next"], out["then"]), ("prevue setup --background", "prevue warmup " + f + " --background"))

    def test_닿지_못하면_셸을_바꾼다(self):
        plan, f = self.ready_plan()
        out, rc = self.doctor(plan, f, blocked=True)
        self.assertEqual((rc, out["missing"], out["networkBlocked"]), (1, ["network"], True))

    def test_Codex_샌드박스_설정_전(self):
        plan, f = self.ready_plan()
        env = {"HOME": self.tmp.name, "CODEX_SANDBOX_NETWORK_DISABLED": "1"}
        out, _ = self.doctor(plan, f, env=env)
        self.assertEqual(out["missing"][0], "sandbox")
        self.assertFalse(out["sandbox"]["configured"])

    def test_Codex_샌드박스_설정_뒤_재시작_전(self):
        plan, f = self.ready_plan()
        os.makedirs(os.path.join(self.tmp.name, ".codex"))
        with open(os.path.join(self.tmp.name, ".codex", "config.toml"), "w") as fh:
            fh.write('[sandbox_workspace_write]\nnetwork_access = true\nwritable_roots = ["%s/.prevue"]\n' % self.tmp.name)
        out, _ = self.doctor(plan, f, env={"HOME": self.tmp.name, "CODEX_SANDBOX_NETWORK_DISABLED": "1"})
        self.assertTrue(out["sandbox"]["restartNeeded"])

    def test_판올림_뒤_샌드박스의_start_는_권한_상승(self):
        plan, f = self.ready_plan()
        out, _ = self.doctor(plan, f, unbaked=True, env={"HOME": self.tmp.name, "CODEX_SANDBOX": "seatbelt"})
        self.assertTrue(out["startNeedsEscalation"])

    # NFR-17. 판올림하면 새 체크아웃에는 데몬이 없고 실행 파일도 안 구워졌다 — show 가 스스로 띄우거나(아래 8c),
    # 샌드박스라 권한 상승이 들면 show(1) 다음 next 하나(2)가 첫 프리뷰를 내야 한다.
    # doctor·setup·warmup 을 거치거나 start 뒤에 show 를 또 쳐야 하면 3회가 된다.
    def test_판올림_뒤에도_첫_프리뷰는_두_번(self):
        plan, f = self.ready_plan()
        out, rc = self.doctor(plan, f, unbaked=True, env={"HOME": self.tmp.name})
        self.assertEqual((rc, out["missing"], out["next"]), (1, ["daemon"], "prevue show " + f))
        self.assertNotIn("then", out)
        out, rc = self.doctor(plan, f, unbaked=True, env={"HOME": self.tmp.name, "CODEX_SANDBOX": "seatbelt"})
        self.assertEqual((rc, out["missing"], out["startNeedsEscalation"]), (1, ["daemon"], True))
        self.assertRegex(out["next"], r"^prevue start .* --show " + re.escape(f) + "$")
        self.assertNotIn("then", out)

    def test_고를_것이_남으면_2(self):
        r = self.repo(":app")
        r.built(":app", "devRelease")
        out, rc = self.doctor(r.plan(":app"), "")
        self.assertEqual(rc, 2)
        self.assertEqual(out["need"], "choose")

    def test_agy_셸에서_부르면_허용_규칙을_싣되_진행을_막지_않는다(self):
        plan, f = self.ready_plan()
        out, rc = self.doctor(plan, f, env={"HOME": self.tmp.name, "ANTIGRAVITY_AGENT": "1"})
        self.assertEqual(out["mcpAllow"], {"rule": "mcp(prevue_prevue/*)", "say": P.say("agy-mcp-allow", rule="mcp(prevue_prevue/*)")})
        self.assertEqual((out["missing"], rc), (["daemon"], 1))
        self.assertFalse({"ask", "tell"} & set(out))

    def test_MCP_서버가_부르거나_agy가_아니면_허용_규칙이_없다(self):
        plan, f = self.ready_plan()
        for env in ({"ANTIGRAVITY_AGENT": "1", "PREVUE_MCP": "1"}, {}, {"CODEX_SANDBOX": "seatbelt"}):
            out, _ = self.doctor(plan, f, env=dict(env, HOME=self.tmp.name))
            self.assertNotIn("mcpAllow", out, env)

    # D-86. 준비가 덜 되면 응답이 사람에게 물을 문장(ask)을 싣는다 — 상황마다 문장이 하나로 정해지고, 승인 둘을 섞지 않는다.
    def test_데몬만_없으면_묻지_않는다(self):
        plan, f = self.ready_plan()
        out, _ = self.doctor(plan, f)
        self.assertEqual(out["missing"], ["daemon"])
        self.assertFalse({"ask", "tell", "options"} & set(out))

    def test_빌드_설정만_없으면_그_승인을_묻는다(self):
        r = self.repo(":app")
        f = r.src(":app")
        r.built(":app", "debug")
        out, _ = self.doctor(r.plan(":app", f), f)
        self.assertEqual(out["missing"], ["dump", "daemon"])
        self.assertEqual(out["ask"], P.say("dump") + " " + P.say("proceed"))
        self.assertNotIn("components", out["ask"])
        self.assertNotIn("options", out)

    def test_둘_다_없으면_한_질문으로_한_번(self):
        r = self.repo(":app")
        f = r.src(":app")
        r.built(":app", "debug")
        out, _ = self.doctor(r.plan(":app", f, toolchain=False), f)
        self.assertEqual(out["ask"], P.say("toolchain-dump") + " " + P.say("proceed"))
        self.assertIn("components", out["ask"])
        self.assertIn("build settings", out["ask"])

    def test_툴체인만_없으면_구성_요소만_묻는다(self):
        plan, f = self.ready_plan()
        out, rc = P.doctor(dict(plan[0], toolchain=False), plan[1], False, "", f, "", False, "", False, {"HOME": self.tmp.name})
        self.assertEqual(out["missing"], ["toolchain", "daemon"])
        self.assertEqual(out["ask"], P.say("toolchain") + " " + P.say("proceed"))
        self.assertNotIn("build settings", out["ask"])

    def test_브랜치가_바뀌면_다시_읽는_문장(self):
        r = self.repo(":app")
        f = r.src(":app")
        r.built(":app", "devDebug", time.time())
        r.dump(":app", "dev2Debug")
        out, _ = self.doctor(r.plan(":app", f), f)
        self.assertEqual(out["variantChanged"], {"from": ["dev2Debug"]})
        self.assertEqual(out["ask"], P.say("dump-changed") + " " + P.say("proceed"))

    def test_빌드_파일이_바뀌어_낡은_덤프도_다시_읽는_문장(self):
        plan, f = self.ready_plan()
        out, _ = self.doctor((dict(plan[0], classpath=None, dumpOutdated="/x.json"), 1), f)
        self.assertEqual(out["ask"], P.say("dump-changed") + " " + P.say("proceed"))   # "first time opening"은 거짓이다

    def test_후보가_비면_고르기를_묻지_않는다(self):
        r = self.repo(":core:ui")
        out = P.warmup_resources(r.root, ":core:ui", "debug", r.dump(":core:ui", "debug"), "", "/abs/Screen.kt")[1]
        self.assertFalse({"ask", "options"} & set(out))

    def test_앱_고르기와_승인을_한_질문으로(self):
        r = self.repo(":app", ":wear", ":core:ui")
        f = r.src(":core:ui")
        r.built(":core:ui", "debug")
        r.apk(":app", "debug")
        r.apk(":wear", "debug")
        out, rc = self.doctor(r.plan(":core:ui", f), f)
        self.assertEqual((rc, out["missing"]), (2, ["dump", "daemon"]))
        self.assertEqual(out["options"], [":app", ":wear"])
        self.assertEqual(out["ask"], P.say("choose-app") + " " + P.say("dump"))
        self.assertNotIn(P.say("proceed"), out["ask"])        # 후보 하나를 고르는 것이 곧 승인이다
        self.assertIn("--resources-from <:app|:wear>", out["next"])

    def test_툴체인도_없으면_고르기는_then_의_자리에서(self):
        r = self.repo(":app", ":wear", ":core:ui")
        f = r.src(":core:ui")
        r.built(":core:ui", "debug")
        r.apk(":app", "debug")
        r.apk(":wear", "debug")
        out, _ = self.doctor(r.plan(":core:ui", f, toolchain=False), f)
        self.assertEqual((out["next"], out["options"]), ("prevue setup --background", [":app", ":wear"]))
        self.assertEqual(out["ask"], P.say("choose-app") + " " + P.say("toolchain-dump"))

    def test_닿지_못하면_전하고_멈춘다(self):
        plan, f = self.ready_plan()
        out, _ = self.doctor(plan, f, blocked=True)
        self.assertEqual(out["tell"], P.say("network"))
        self.assertNotIn("ask", out)

    def test_Codex_샌드박스는_넣을_값과_함께_동의를_묻는다(self):
        plan, f = self.ready_plan()
        out, _ = self.doctor(plan, f, env={"HOME": self.tmp.name, "CODEX_SANDBOX_NETWORK_DISABLED": "1"})
        self.assertIn('writable_roots = ["%s/.prevue"]' % self.tmp.name, out["ask"])
        self.assertIn(os.path.join(self.tmp.name, ".codex", "config.toml"), out["ask"])
        self.assertNotIn("{", out["ask"].replace("{…}", ""))   # 채우지 못한 자리가 없다
        self.assertEqual(out["tell"], P.say("sandbox-restart"))

    def test_Codex_재시작만_남았으면_묻지_않고_전한다(self):
        plan, f = self.ready_plan()
        os.makedirs(os.path.join(self.tmp.name, ".codex"))
        with open(os.path.join(self.tmp.name, ".codex", "config.toml"), "w") as fh:
            fh.write('[sandbox_workspace_write]\nnetwork_access = true\nwritable_roots = ["%s/.prevue"]\n' % self.tmp.name)
        out, _ = self.doctor(plan, f, env={"HOME": self.tmp.name, "CODEX_SANDBOX_NETWORK_DISABLED": "1"})
        self.assertEqual(out["tell"], P.say("sandbox-restart"))
        self.assertNotIn("ask", out)

    def test_문장_파일은_모두_쓰인다(self):
        with open(P.__file__, encoding="utf-8") as fh:
            src = fh.read()
        with open(os.path.join(os.path.dirname(os.path.dirname(P.__file__)), "bin", "prevue"), encoding="utf-8") as fh:
            src += fh.read()             # python3 문장은 bin/prevue 가 python 없이 읽는다
        for name in sorted(n[:-4] for n in os.listdir(P.ASK_DIR)):
            with self.subTest(name=name):
                self.assertRegex(src, r'"%s"|ask/%s\.txt' % (re.escape(name), re.escape(name)))

    # NFR-17 · 8c. 덤프는 있는데 데몬만 없으면 show 가 next 의 start 를 스스로 쳐 첫 프리뷰가 한 번이다.
    # 승인이나 사람의 답이 드는 것(툴체인 · 덤프 · 고를 것 · 샌드박스 권한 상승)이 남으면 띄우지 않고 doctor 로 보낸다.
    def test_데몬만_없으면_show_가_스스로_띄운다(self):
        plan, f = self.ready_plan()
        out, _ = self.doctor(plan, f, unbaked=True)
        self.assertEqual(P.autostart(out), ["--classpath", out["classpath"]])
        self.assertEqual(out["next"], "prevue show " + f)

    def test_승인이_드는_것이_남으면_띄우지_않는다(self):
        r = self.repo(":app")
        f = r.src(":app")
        r.built(":app", "debug")
        out, _ = self.doctor(r.plan(":app", f, toolchain=False), f)
        self.assertIsNone(P.autostart(out))
        plan, f = self.ready_plan()
        out, _ = self.doctor(plan, f, unbaked=True, env={"HOME": self.tmp.name, "CODEX_SANDBOX": "seatbelt"})
        self.assertIsNone(P.autostart(out))
        out, _ = self.doctor(plan, f, blocked=True)
        self.assertIsNone(P.autostart(out))

    def test_리소스를_빌리면_그_덤프도_넘긴다(self):
        h = {"missing": ["daemon"], "classpath": "/p/lib.json", "resourcesFrom": ":app", "resourcesClasspath": "/p/app.json"}
        self.assertEqual(P.autostart(h), ["--classpath", "/p/lib.json", "--resources-from", "/p/app.json"])
        self.assertIsNone(P.autostart(dict(h, resourcesClasspath=None)))      # 제공자 덤프가 없으면 warmup 이다

    def test_낡은_덤프는_준비됨이_아니고_띄우지_않는다(self):
        # 이슈 #152 — missing [] 로 답해 show 가 옛 덤프로 데몬을 띄웠고 15장이 전부 실패했다
        r = self.repo(":app")
        f = r.src(":app")
        r.apk(":app", "debug")
        P.stamp_build_files(r.dump(":app", "debug", apk="x.ap_"), r.root)
        with open(os.path.join(r.root, "settings.gradle.kts"), "a") as fh:
            fh.write("// 개명\n")
        out, rc = self.doctor(r.plan(":app", f), f)
        self.assertEqual((rc, out["missing"]), (1, ["dump", "daemon"]))
        self.assertTrue(out["next"].startswith("prevue warmup "))
        self.assertIsNone(P.autostart(out))


# ── warmup ──────────────────────────────────────────────────────────────────

class Seat(unittest.TestCase):
    """같은 저장소의 데몬 중 어디에 말하나(D-50) — 앱마다 데몬 하나."""
    APP = json.dumps({"module": ":feature:foryou", "modules": [":feature:foryou", ":core:ui", ":app"], "variant": "demoDebug"})
    CATALOG = json.dumps({"module": ":app-nia-catalog", "modules": [":app-nia-catalog", ":core:ui"], "variant": "debug"})
    LINES = ["8801\t" + APP, "8802\t" + CATALOG]

    def test_그_모듈을_그리는_데몬(self):
        self.assertEqual(P.seat(self.LINES, ":app-nia-catalog"), "8802")

    def test_두_앱이_함께_담은_모듈은_최근_것(self):
        self.assertEqual((P.seat(self.LINES, ":core:ui", "", "8802"), P.seat(self.LINES, ":core:ui", "", "8801")), ("8802", "8801"))

    def test_모듈을_안_주면_최근_것(self):
        self.assertEqual((P.seat(self.LINES, "", "", "8802"), P.seat(self.LINES, "")), ("8802", "8801"))

    def test_status_에_다른_앱_데몬을_싣는다(self):
        self.assertEqual([d["port"] for d in json.loads(P.with_daemons(self.APP, self.LINES))["daemons"]], [8801, 8802])
        self.assertNotIn("daemons", json.loads(P.with_daemons(self.APP, self.LINES[:1])))


class Own(unittest.TestCase):
    """이 체크아웃이 띄운 데몬만 쓴다 — 다른 워크트리·옛 판의 데몬은 코드가 다르다."""
    MINE = "8801\t" + json.dumps({"module": ":app", "root": "/w/a"})
    OTHER = "8802\t" + json.dumps({"module": ":app", "root": "/w/b"})
    OLD = "8803\t" + json.dumps({"module": ":app"})

    def test_내_체크아웃의_데몬만(self):
        self.assertEqual(P.own([self.MINE, self.OTHER, self.OLD], "/w/a"), [self.MINE])

    CLAUDE = "/h/.claude/plugins/cache/prevue/prevue/"
    CODEX = "/h/.codex/plugins/cache/prevue/prevue/"

    def line(self, port, root):
        return "%d\t%s" % (port, json.dumps({"module": ":app", "root": root}))

    def test_같은_릴리즈를_깐_다른_에이전트의_데몬은_내_것이다(self):
        codex = self.line(8816, self.CODEX + "0.10.0")
        self.assertEqual(P.own([codex], self.CLAUDE + "0.10.0"), [codex])

    def test_판이_다른_릴리즈는_남이다(self):
        self.assertEqual(P.own([self.line(8816, self.CODEX + "0.10.0")], self.CLAUDE + "0.9.0"), [])

    def test_개발_체크아웃은_릴리즈와_판이_같아도_남이다(self):
        # 워크트리의 코드는 고치는 중이라 VERSION 이 같아도 같은 코드가 아니다
        dev = self.line(8817, "/w/compose-preview-standalone")
        self.assertEqual(P.own([dev], self.CLAUDE + "0.10.0"), [])
        self.assertEqual(P.own([self.line(8816, self.CODEX + "0.10.0")], "/w/compose-preview-standalone"), [])

    def test_릴리즈_판은_플러그인_캐시_경로에서만_읽는다(self):
        self.assertEqual((P.release_of(self.CODEX + "0.10.0"), P.release_of("/w/prevue/0.10.0"), P.release_of(self.CODEX + "0.10.0/bin")),
                         ("0.10.0", None, None))

    def agy(self, folder, version=None):
        d = os.path.join(self.home.name, ".gemini", "config", "plugins", folder)
        os.makedirs(d)
        if version:
            with open(os.path.join(d, "installed_version.json"), "w") as f:
                json.dump({"version": version}, f)
        return d

    def setUp(self):
        self.home = tempfile.TemporaryDirectory()
        self.addCleanup(self.home.cleanup)

    def test_agy_마켓플레이스_설치는_같은_판의_다른_에이전트와_데몬을_함께_쓴다(self):
        agy = self.agy("-1870732469773246571", "0.10.0")
        codex = self.line(8816, self.CODEX + "0.10.0")
        self.assertEqual(P.release_of(agy), "0.10.0")
        self.assertEqual(P.own([codex], agy), [codex])
        self.assertEqual(P.own([self.line(8818, agy)], self.CLAUDE + "0.10.0"), [self.line(8818, agy)])
        self.assertEqual(P.own([codex], self.agy("prevue", "0.9.0")), [])

    def test_agy_로컬_설치는_판_기록이_없어_경로로만_같다(self):
        # agy plugin install <폴더> 는 installed_version.json 을 남기지 않는다 — 고치는 중인 체크아웃일 수 있다
        agy = self.agy("prevue")
        self.assertIsNone(P.release_of(agy))
        self.assertEqual(P.own([self.line(8816, self.CODEX + "0.10.0")], agy), [])
        self.assertEqual(P.own([self.line(8818, agy)], agy), [self.line(8818, agy)])

    def test_agy_가_폴더를_갈아_끼우면_옛_판으로_뜬_데몬은_남이다(self):
        agy = self.agy("prevue")
        with open(os.path.join(agy, "VERSION"), "w") as f:
            f.write("0.25.0\n")
        old = "8818\t" + json.dumps({"module": ":app", "root": agy, "version": "0.24.1"})
        same = "8819\t" + json.dumps({"module": ":app", "root": agy, "version": "0.25.0"})
        unknown = "8820\t" + json.dumps({"module": ":app", "root": agy})
        self.assertEqual(P.own([old, same, unknown], agy), [same])
        self.assertEqual(P.own([old, same, unknown], agy, any_version=True), [old, same, unknown])

    def test_판_기록이_있는_agy_설치도_같은_경로의_옛_판_데몬은_남이다(self):
        agy = self.agy("prevue", "0.25.0")
        with open(os.path.join(agy, "VERSION"), "w") as f:
            f.write("0.25.0\n")
        old = "8818\t" + json.dumps({"module": ":app", "root": agy, "version": "0.24.1"})
        self.assertEqual(P.own([old], agy), [])

    def test_내리는_쪽은_갈아_끼우기_전에_뜬_이_설치의_데몬도_내_것으로_본다(self):
        agy = self.agy("prevue")
        with open(os.path.join(agy, "VERSION"), "w") as f:
            f.write("0.25.0\n")
        old = "8818\t" + json.dumps({"module": ":app", "modules": [":app"], "variant": "debug", "root": agy, "version": "0.24.1"})
        self.assertEqual(P.warmup_daemons([old], ":app", "debug", agy), (["8818"], []))


class AgySandbox(unittest.TestCase):
    def test_agy_세션이고_localhost_가_막혔을_때만_샌드박스다(self):
        self.assertTrue(P.agy_sandboxed({"ANTIGRAVITY_AGENT": "1"}, blocked=lambda: True))
        self.assertFalse(P.agy_sandboxed({"ANTIGRAVITY_AGENT": "1"}, blocked=lambda: False))
        self.assertFalse(P.agy_sandboxed({}, blocked=lambda: True))

    def test_막히지_않은_곳에서는_localhost_에_닿는다(self):
        self.assertFalse(P.loopback_blocked())


class GradleFailure(Case):
    def test_안쪽_원인을_읽는다(self):
        # 첫 "> " 줄은 껍데기다. 마지막 들여쓴 줄이 진짜 이유다
        self.assertEqual(P.gradle_why(fixture("gradle-variant-missing.txt")),
                         ":feature:foryou:impl has no variant 'debug' — debug variant candidates: prodDebug, demoDebug")

    def test_Try_아래의_줄은_원인이_아니다(self):
        self.assertEqual(P.gradle_why(fixture("gradle-compile-failed.txt")), "Compilation error. See log for more details")

    def test_후보가_있으면_규칙으로_다시_뜬다(self):
        retry, host, resp = P.dump_failure(fixture("gradle-variant-missing.txt"), ":feature:foryou:impl", "debug", False)
        self.assertEqual((retry, host), ("demoDebug", ""))
        self.assertIn("debug variant candidates", resp["error"])

    def test_이유가_없으면_확인할_것을_말한다(self):
        retry, host, resp = P.dump_failure(fixture("gradle-no-reason.txt"), ":app", "debug", False)
        self.assertEqual((retry, host), ("", ""))
        self.assertEqual(resp["error"], "the classpath dump failed — check the module name and variant (:app / debug)")


    def kmp(self, hosts, resfrom="", repo=""):
        why = (":app:ui is a KMP module — it is drawn from the dump of the Android app module that includes it. Warm up with a file of "
               "the app module and this module's previews come up from that dump" + (" — apps that include it: " + hosts if hosts else ""))
        err = fixture("gradle-variant-missing.txt").replace(
            ":feature:foryou:impl has no variant 'debug' — debug variant candidates: prodDebug, demoDebug", why)
        return P.dump_failure(err, ":app:ui", "debug", False, resfrom, "/r/app/ui/src/commonMain/kotlin/A.kt", repo)

    def test_KMP_모듈을_담은_앱이_하나면_그_앱을_규칙대로_뜬다(self):
        self.assertEqual(self.kmp(":app:android [benchmarkDebug, debug]")[:2], ("", ":app:android|debug"))
        self.assertEqual(self.kmp(":app:android [prodDebug, demoDebug]")[:2], ("", ":app:android|demoDebug"))

    def test_KMP_모듈을_담은_앱이_여럿이면_고르게_한다(self):
        retry, host, resp = self.kmp(":k9 [debug]; :tb [debug]")
        self.assertEqual((retry, host, resp["need"], resp["choose"]), ("", "", "choose", ["resourcesFrom"]))
        self.assertEqual(resp["next"], "prevue warmup /r/app/ui/src/commonMain/kotlin/A.kt --resources-from <:k9|:tb> --background")
        self.assertIn("ask", resp)

    def test_KMP_모듈의_앱을_사람이_골랐으면_그것을_뜬다(self):
        self.assertEqual(self.kmp(":k9 [debug]; :tb [fossDebug]", "tb")[1], ":tb|fossDebug")
        self.assertEqual(self.kmp("", ":app")[1], ":app|debug")          # 앱이 평가 전이라 못 찾았다(configure-on-demand)

    def test_KMP_모듈의_앱을_못_찾았는데_사람이_골랐으면_그_앱에서_관찰된_변형을_뜬다(self):
        r = self.repo(":app", ":app:ui")
        r.built(":app", "fossDebug")
        self.assertEqual(self.kmp("", ":app", r.root)[1], ":app|fossDebug")

    def test_KMP_모듈을_담지_않은_앱을_골랐으면_담은_앱들_중에서_다시_고르게_한다(self):
        for hosts in (":k9 [debug]; :tb [debug]", ":k9 [debug]"):
            retry, host, resp = self.kmp(hosts, ":wear")
            self.assertEqual((host, resp["need"]), ("", "choose"), hosts)
            self.assertTrue(resp["error"].startswith(":wear doesn't include :app:ui"), resp["error"])

    def test_KMP_모듈을_담은_앱을_못_찾으면_지금_안내로_멈춘다(self):
        retry, host, resp = self.kmp("")
        self.assertEqual((retry, host), ("", ""))
        self.assertIn("Warm up with a file of the app module", resp["error"])


class WarmupResources(Case):
    def test_후보가_없거나_여럿이면_묻는다(self):
        r = self.repo(":app", ":wear", ":core:ui")
        dump = r.dump(":core:ui", "debug")
        self.assertEqual(P.warmup_resources(r.root, ":core:ui", "debug", dump, "")[1]["choose"], ["resourcesFrom"])
        r.apk(":app", "debug")
        r.apk(":wear", "debug")
        self.assertEqual(len(P.warmup_resources(r.root, ":core:ui", "debug", dump, "")[1]["resourceApks"]), 2)

    def test_Gradle_뒤에_고를_것이_남으면_고르기만_묻는다(self):
        r = self.repo(":app", ":wear", ":core:ui")
        dump = r.dump(":core:ui", "debug")
        r.apk(":app", "debug")
        r.apk(":wear", "debug")
        out = P.warmup_resources(r.root, ":core:ui", "debug", dump, "", "/abs/Screen.kt")[1]
        self.assertEqual((out["ask"], out["options"]), (P.say("choose-app"), [":app", ":wear"]))   # 승인은 이미 받았다
        self.assertEqual(out["next"], "prevue warmup /abs/Screen.kt --resources-from <:app|:wear> --background")

    def test_빌드된_APK가_하나도_없으면_include_목록에서_고른다(self):
        r = self.repo(":app", ":wear", ":core:ui")
        out = P.warmup_resources(r.root, ":core:ui", "debug", r.dump(":core:ui", "debug"), "", "/abs/Screen.kt")[1]
        self.assertEqual(out["options"], [":app", ":wear"])
        self.assertEqual(out["next"], "prevue warmup /abs/Screen.kt --resources-from <:app|:wear> --background")

    def test_리소스_모듈의_변형은_그_모듈의_것(self):
        r = self.repo(":app", ":core:ui")
        r.built(":app", "dev2Debug", when=1000)
        r.built(":app", "devDebug", when=2000)
        self.assertEqual(P.resource_variant(r.root, ":app", "debug"), "devDebug")

    def test_plan_은_리소스_덤프를_그_모듈의_변형으로_찾는다(self):
        r = self.repo(":app", ":core:ui")
        f = r.src(":core:ui")
        r.built(":core:ui", "debug", when=1000)
        r.built(":app", "devDebug", when=2000)
        r.apk(":app", "devDebug")
        r.dump(":core:ui", "debug")
        res = r.dump(":app", "devDebug", apk="x.ap_")
        out, _ = r.plan(":core:ui", f)
        self.assertEqual((out["resourcesFrom"], out["resourcesClasspath"]), (":app", res))


if __name__ == "__main__":
    unittest.main()


class Hosts(unittest.TestCase):
    ST = json.dumps({"module": ":feature:foryou:impl", "variant": "demoDebug", "modules": [":core:ui", ":feature:foryou:impl", ":app"]})

    def test_다른_변형이나_앱_밖이면_아니다(self):
        self.assertFalse(P.hosts(self.ST, ":core:ui", "prodDebug"))
        self.assertFalse(P.hosts(self.ST, ":feature:x"))
        self.assertFalse(P.hosts("", ":core:ui"))

    def test_modules가_없는_옛_데몬은_자기_모듈만(self):
        old = json.dumps({"module": ":app", "variant": "debug", "last": {"compile": {"module": ":lib"}}})
        self.assertEqual(P.daemon_status(old)[:2], (":app", [":app"]))
        self.assertFalse(P.hosts(old, ":lib"))
