import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "lint"))
import comments  # noqa: E402
import lint  # noqa: E402

KT = "src/server/infra/src/main/kotlin/prevue/infrastructure/A.kt"
KT_TEST = "src/server/app/src/test/kotlin/prevue/server/ATest.kt"


class KotlinStale(unittest.TestCase):
    def test_고친_파일의_주석은_KDoc_줄끝_블록_모두_짚는다(self):
        text = "/** 역할 */\nclass A {\n    val a = 1 // 끝\n\n    // 첫 줄\n    // 둘째 줄\n    fun f() = a\n}\n/*\n 여러 줄\n*/\n"
        self.assertEqual(comments.kotlin_stale(text), [1, 3, 5, 9])

    def test_외부_한_줄과_도구_지시문은_놓아준다(self):
        text = "// 외부: layoutlib 17 은 X 를 안 준다\nval a = 1\n//noinspection Unused\nval b = 2\n"
        self.assertEqual(comments.kotlin_stale(text), [])

    def test_이어진_외부_블록은_짚는다(self):
        self.assertEqual(comments.kotlin_stale("// 외부: 첫 줄\n// 둘째 줄\nval a = 1\n"), [1])

    def test_문자열_안의_주석_모양은_주석이_아니다(self):
        self.assertEqual(comments.kotlin_stale('val a = "// 아님 /* 아님 */"\n'), [])

    def test_생성물_표지가_머리에_있으면_건너뛴다(self):
        self.assertEqual(comments.kotlin_stale("// 생성물이다. x 로 만든다\n// 속 주석\nval a = 1\n"), [])

    def test_새_주석으로_짚은_줄은_다시_짚지_않는다(self):
        self.assertEqual(comments.kotlin_stale("// 새\nval a = 1\n// 옛\n", {1}), [3])


class ShellComments(unittest.TestCase):
    def test_주석이_아닌_샵은_건너뛴다(self):
        text = "\n".join([
            "#!/bin/bash",
            'echo "$#" ${#x} "a # b" \'c # d\'',
            "cat <<EOF",
            "# heredoc 본문",
            "EOF",
            "cat <<-'END'",
            "\t# 들여쓴 본문",
            "\tEND",
            "x=a#b",
            "echo 1 # 끝",
            "  # 홀로",
        ])
        self.assertEqual(sorted(comments.shell_comments(text)), [1, 10, 11])

    def test_큰따옴표_안의_명령_치환은_새_따옴표_문맥이다(self):
        text = "x=\"$(sed 's/\"a\"/b/' f)\"\n# 밖\ny=\"$(( 1 + (2) ))\" # 끝\nz=\"#아님\"\n"
        self.assertEqual(sorted(comments.shell_comments(text)), [2, 3])

    def test_여러_줄_따옴표_안의_샵은_주석이_아니다(self):
        self.assertEqual(comments.shell_comments('x="a\n# 안\nb"\n# 밖\n'), {4: "# 밖"})


class ScriptNewComments(unittest.TestCase):
    def new(self, path, text, changed, old=""):
        return comments.new_script_comments(path, text, changed, old)

    def test_셸에_새로_단_주석을_한_줄이어도_짚는다(self):
        text = "#!/bin/bash\n# 머리\nset -u\nf() { :; } # 끝\n"
        self.assertEqual(self.new("plugin/bin/prevue-mcp", text, {1, 2, 3, 4}), [2, 4])

    def test_옛_문구_그대로인_주석은_새_주석이_아니다(self):
        old = "# 머리\nset -u\n"
        self.assertEqual(self.new("plugin/bin/prevue-mcp", "# 머리\nset -eu\n", {1, 2}, old), [])
        self.assertEqual(self.new("plugin/bin/prevue-mcp", "# 고친 머리\nset -u\n", {1}, old), [1])

    def test_파이썬은_토큰으로_읽어_문자열_안의_샵을_건너뛴다(self):
        text = 's = "# 아님"\nx = 1  # 끝\n# 홀로\ny = 2  # noqa: E402\n'
        self.assertEqual(self.new("plugin/runtime/a.py", text, {1, 2, 3, 4}), [2, 3])

    def test_첫_줄이_아닌_샵느낌표는_새_주석이다(self):
        self.assertEqual(self.new("plugin/bin/prevue-mcp", "#!/bin/bash\nset -u\n#! 주의\n", {1, 2, 3}), [3])

    def test_파이썬_인코딩_선언은_첫_두_줄에서만_놓아준다(self):
        text = "#!/usr/bin/env python3\n# coding=utf-8\nx = 1\n# coding: utf-8\n"
        self.assertEqual(self.new("plugin/runtime/a.py", text, {1, 2, 3, 4}), [4])
        self.assertEqual(self.new("plugin/runtime/a.py", "# -*- coding: utf-8 -*-\nx = 1\n", {1, 2}), [])

    def test_외부_한_줄은_놓아준다(self):
        self.assertEqual(self.new("plugin/runtime/a.py", "# 외부: macOS 기본 python 은 3.9 다\nx = 1\n", {1, 2}), [])

    def test_읽지_못하는_파이썬은_ValueError(self):
        with self.assertRaises(ValueError):
            comments.python_comments('s = """열린 채\n')


class ScriptStale(unittest.TestCase):
    def test_고친_파일에_남은_주석을_이어진_덩어리마다_짚는다(self):
        shell = "#!/bin/sh\n# 첫 줄\n# 둘째 줄\nset -u\necho 1 # 끝\n"
        self.assertEqual(comments.script_stale("src/clients/mcp/bin/prevue-mcp", shell), [2, 5])
        python = "# 머리\nx = 1  # 끝\n\n# 홀로\ny = '# 아님'\n"
        self.assertEqual(comments.script_stale("src/launcher/a.py", python), [1, 4])

    def test_shebang_인코딩_지시문_외부_한_줄은_놓아준다(self):
        python = "#!/usr/bin/env python3\n# coding: utf-8\nimport a  # noqa: E402\n\n# 외부: macOS 기본 python 은 3.9 다\nx = 1\n"
        self.assertEqual(comments.script_stale("src/launcher/a.py", python), [])
        shell = "#!/bin/sh\n\n# shellcheck disable=SC2086\nset -u\n"
        self.assertEqual(comments.script_stale("src/clients/mcp/bin/prevue-mcp", shell), [])

    def test_이어진_외부_블록은_짚는다(self):
        self.assertEqual(comments.script_stale("src/launcher/a.py", "x = 1\n# 외부: 첫 줄\n# 둘째 줄\n"), [2])

    def test_생성물_표지가_머리에_있으면_건너뛴다(self):
        self.assertEqual(comments.script_stale("src/launcher/a.py", "# 생성물이다. x 로 만든다\n# 속 주석\nx = 1\n"), [])

    def test_새_주석으로_짚은_줄은_다시_짚지_않는다(self):
        self.assertEqual(comments.script_stale("src/launcher/a.py", "# 새\nx = 1\n# 옛\n", {1}), [3])


class Scope(unittest.TestCase):
    def test_닿는_파일의_범위(self):
        self.assertTrue(lint.kotlin_file(KT))
        self.assertTrue(lint.kotlin_file(KT_TEST))
        self.assertFalse(lint.kotlin_file("tests/lint/layer/prevue/A.kt"))
        self.assertTrue(lint.viewer_file("src/clients/viewer/src/a.tsx"))
        self.assertTrue(lint.viewer_file("src/clients/viewer/stories/a.stories.tsx"))
        self.assertTrue(lint.viewer_file("src/clients/viewer/lint/a.mjs"))
        self.assertFalse(lint.viewer_file("src/clients/viewer/node_modules/x/a.js"))
        self.assertFalse(lint.viewer_file("src/clients/viewer/src/a.d.ts"))
        self.assertTrue(lint.script_file("plugin/bin/prevue-mcp"))
        self.assertTrue(lint.script_file("plugin/runtime/prevue_plan.py"))
        self.assertFalse(lint.script_file("plugin/runtime/help/wait.txt"))
        self.assertTrue(lint.script_file("src/clients/mcp/bin/prevue-mcp"))
        self.assertTrue(lint.script_file("src/launcher/prevue_plan.py"))
        self.assertFalse(lint.script_file("src/clients/mcp/help/wait.txt"))
        for path in ("tools/dev_client.py", "tools/fixture-warmup.py", "tools/setup-offline.py", "tools/stop-worktree.py",
                     "src/clients/mcp/bin/prevue-mcp", "src/launcher/a.py", "src/clients/sdk/a.py", "src/clients/mcp/a.py"):
            self.assertTrue(lint.script_source(path))
        self.assertFalse(lint.script_source("plugin/bin/prevue-mcp"))
        self.assertFalse(lint.script_source("plugin/runtime/launcher/a.py"))


class Touched(unittest.TestCase):
    def setUp(self):
        self.cwd = os.getcwd()
        self.dir = tempfile.mkdtemp()
        os.chdir(self.dir)
        self.git("init", "-q")
        self.git("config", "user.email", "lint@test")
        self.git("config", "user.name", "lint")
        for path in ("src/clients/viewer/src/moved.ts", "src/clients/viewer/src/edited.ts", "src/clients/viewer/src/trimmed.ts", "src/clients/viewer/src/same.ts"):
            self.write(path, "export const a = 1;\nexport const b = 2;\n")
        self.git("add", "-A")
        self.git("commit", "-qm", "base")
        self.base = self.git("rev-parse", "HEAD").strip()

    def tearDown(self):
        os.chdir(self.cwd)

    def git(self, *args):
        return subprocess.run(["git"] + list(args), check=True, capture_output=True, text=True).stdout

    def write(self, path, text):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)

    def test_이름만_바꾼_파일은_빼고_지운_줄만_있는_파일과_새_파일은_넣는다(self):
        self.git("mv", "src/clients/viewer/src/moved.ts", "src/clients/viewer/src/renamed.ts")
        self.write("src/clients/viewer/src/edited.ts", "export const a = 3;\nexport const b = 2;\n")
        self.write("src/clients/viewer/src/trimmed.ts", "export const a = 1;\n")
        self.write(KT, "val a = 1\n")
        self.assertEqual(lint.touched_files(self.base), sorted([KT, "src/clients/viewer/src/edited.ts", "src/clients/viewer/src/trimmed.ts"]))

    def test_닿은_셸과_파이썬의_옛_주석은_stale_새_주석은_new로_한_번씩만_짚는다(self):
        launcher, entry = "src/launcher/a.py", "src/clients/mcp/bin/prevue-mcp"
        self.write(launcher, "# 옛\nx = 1\n")
        self.write(entry, "#!/bin/sh\n# 옛\nset -u\n")
        self.write("src/launcher/same.py", "# 닿지 않음\nz = 1\n")
        self.write("src/launcher/moved.py", "# 옮기기만 함\n" + "".join("m%d = %d\n" % (i, i) for i in range(8)))
        self.write("plugin/bin/prevue-mcp", "#!/bin/sh\n# 옛\nset -u\n")
        self.git("add", "-A")
        self.git("commit", "-qm", "scripts")
        base = self.git("rev-parse", "HEAD").strip()
        self.git("mv", "src/launcher/moved.py", "src/launcher/renamed.py")
        self.write(launcher, "# 옛\nx = 2\n# 새\ny = 1\n")
        self.write(entry, "#!/bin/sh\n# 옛\nset -eu\n")
        self.write("plugin/bin/prevue-mcp", "#!/bin/sh\n# 옛\nset -eu\n")
        new = lint.new_script_comments(base)
        self.assertEqual([(f.path, f.line, f.rule) for f in new], [(launcher, 3, "comment/new")])
        stale = lint.stale_comments(lint.touched_files(base), new)
        self.assertEqual([(f.path, f.line, f.rule) for f in stale], [(entry, 2, "comment/stale"), (launcher, 1, "comment/stale")])

    def test_읽지_못하는_파이썬은_검사를_못_했다로_멈춘다(self):
        self.write("src/launcher/broken.py", 's = """열린 채\n')
        with self.assertRaises(lint.Unrunnable):
            lint.stale_comments(["src/launcher/broken.py"], [])

    def test_옛_자리에서_옮긴_파일과_손으로_쓴_자원은_뺀다(self):
        self.write("viewer-src/src/old.ts", "export const a = 1;\n")
        self.git("add", "-A")
        self.git("commit", "-qm", "old")
        base = self.git("rev-parse", "HEAD").strip()
        self.git("mv", "viewer-src/src/old.ts", "src/clients/viewer/src/old.ts")
        self.write("src/clients/viewer/assets/tokens.css", ":root { --a: 1px; }\n")
        self.write("src/clients/viewer/src/fresh.css", ".a {}\n")
        self.git("add", "-A")
        self.assertEqual(lint.touched_files(base), ["src/clients/viewer/src/fresh.css"])

    def test_구운_사본이_있어도_옮기며_이름을_바꾼_원본의_옛_주석은_새_주석이_아니다(self):
        old = "".join("# 이유 %d\nv%d = %d\n" % (i, i, i) for i in range(8))
        self.write("plugin/runtime/daemon_records.py", old)
        self.git("add", "-A")
        self.git("commit", "-qm", "old")
        base = self.git("rev-parse", "HEAD").strip()
        self.git("rm", "-q", "plugin/runtime/daemon_records.py")
        self.write("src/launcher/server_records.py", old + "w = 9\n")
        self.write("plugin/runtime/launcher/server_records.py", old)
        self.git("add", "-A")
        self.assertEqual(lint.new_script_comments(base), [])


if __name__ == "__main__":
    unittest.main()
