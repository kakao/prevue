import os
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest import mock

from test_background import Prepared
from launcher import prevue_plan as P
from launcher.lifecycle import Launcher
from launcher.preview_names import find
from test_toolchain_baked import LIB

SCREEN = "package {package}\n\n@Preview(name = \"a class\")\n@Composable\nprivate fun {name}() {{}}\n"


def write(root, relative, text):
    path = Path(root, relative)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return str(path)


class Finding(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = os.path.realpath(folder.name)

    def screen(self, relative, package="a.b", name="CardPreview"):
        return write(self.root, relative, SCREEN.format(package=package, name=name))

    def test_a_name_is_found_by_every_form_the_server_takes(self):
        path = self.screen("app/src/main/kotlin/cardScreen.kt")
        for target in ("CardPreview", "b.CardPreview", "a.b.CardPreview", "CardScreenKt.CardPreview", "a.b.CardScreenKt.CardPreview"):
            with self.subTest(target):
                self.assertEqual(find(self.root, target), {"a.b.CardScreenKt.CardPreview": path})
        for target in ("x.CardPreview", "Preview", "CardPreview2"):
            with self.subTest(target):
                self.assertEqual(find(self.root, target), {})

    def test_the_file_class_name_can_be_given_in_the_file(self):
        write(self.root, "A.kt", '@file:JvmName("Cards")\n' + SCREEN.format(package="a", name="CardPreview"))
        self.assertEqual(list(find(self.root, "CardPreview")), ["a.Cards.CardPreview"])

    def test_several_matches_are_all_returned_unless_one_is_exact(self):
        self.screen("app/A.kt")
        other = self.screen("lib/B.kt", "c")
        self.assertEqual(list(find(self.root, "CardPreview")), ["a.b.AKt.CardPreview", "c.BKt.CardPreview"])
        self.assertEqual(find(self.root, "c.BKt.CardPreview"), {"c.BKt.CardPreview": other})

    def test_the_same_full_name_in_two_files_is_one_preview(self):
        first = self.screen("app/src/debug/kotlin/A.kt")
        self.screen("app/src/release/kotlin/A.kt")
        self.assertEqual(find(self.root, "CardPreview"), {"a.b.AKt.CardPreview": first})

    def test_a_function_without_a_preview_annotation_is_not_a_preview(self):
        write(self.root, "A.kt", "import x.Preview\n@Preview\nfun Other() {}\n@Composable\nfun Card() {}\n@Preview\nval x = 1\nfun After() {}\n")
        for name, count in (("Card", 0), ("After", 0), ("Other", 1)):
            with self.subTest(name):
                self.assertEqual(len(find(self.root, name)), count)

    def test_a_multipreview_annotation_counts(self):
        write(self.root, "A.kt", "@x.DevicePreviews\nfun Card() {}\n")
        self.assertEqual(list(find(self.root, "Card")), ["AKt.Card"])

    def test_a_multipreview_without_preview_in_its_name_is_read_from_its_declaration(self):
        write(self.root, "V.kt", "@Preview(name = \"dark\")\nannotation class ThemeVariants\n@ThemeVariants\nannotation class AllVariants\nannotation class Plain\n")
        write(self.root, "A.kt", "@ThemeVariants\nfun APreview() {}\n@x.AllVariants\nfun BPreview() {}\n@Plain\nfun CPreview() {}\n")
        self.assertEqual([len(find(self.root, name)) for name in ("APreview", "BPreview", "CPreview")], [1, 1, 0])

    def test_a_file_without_the_word_preview_is_found_only_by_the_full_name_as_on_the_server(self):
        write(self.root, "V.kt", "@Preview\nannotation class ThemeVariants\n")
        path = write(self.root, "A.kt", "package a\n@ThemeVariants\nfun Card() {}\n")
        self.assertEqual((find(self.root, "Card"), find(self.root, "a.Card"), find(self.root, "a.AKt.Card")), ({}, {}, {"a.AKt.Card": path}))

    def test_a_name_that_ends_with_a_dot_matches_nothing(self):
        self.screen("A.kt")
        self.assertEqual(find(self.root, "a.b.AKt."), {})

    def test_tests_outputs_and_nested_repositories_are_left_out(self):
        for relative in ("app/src/test/A.kt", "app/src/androidTest/A.kt", "app/src/testDebug/A.kt", "shared/src/commonTest/A.kt",
                         "app/build/A.kt", ".worktrees/x/A.kt", "sample/A.kt"):
            self.screen(relative)
        gradlew = Path(self.root, "sample/gradlew")
        gradlew.touch()
        gradlew.chmod(0o755)
        self.assertEqual(find(self.root, "CardPreview"), {})
        kept = self.screen("app/src/latest/A.kt")
        self.assertEqual(list(find(self.root, "CardPreview").values()), [kept])


class WithoutServer(Prepared):
    def setUp(self):
        super().setUp()
        self.file = self.repo.src(":core:ui", "Cards.kt")
        Path(self.file).write_text(SCREEN.format(package="a", name="CardPreview"), encoding="utf-8")

    def by_name(self, target="CardPreview", **more):
        return dict(target=target, project=self.repo.root, **more)

    def follow(self, slot, **env):
        return self.prevue(slot["tool"], slot["arguments"], **env)[1]

    def test_the_calls_after_an_unprepared_show_lead_back_to_the_name(self):
        code, out, _ = self.prevue("show", self.by_name())
        self.assertEqual((code, out["nextCall"]["tool"]), (3, "warmup"), out)
        started = self.follow(out["nextCall"], FAKE_SLEEP="20")
        self.assertEqual(started["outcome"], "Started", started)
        self.assertEqual(started["nextCall"], {"tool": "show", "arguments": self.by_name()})
        asked = self.by_name(index=2, params={"a": "b"})
        waiting = self.prevue("show", dict(asked, timeout=1))[1]
        self.assertEqual((waiting["outcome"], waiting["nextCall"]["arguments"]), ("Preparing", asked), waiting)

    def test_a_missing_toolchain_asks_first_and_still_ends_at_the_name(self):
        shutil.rmtree(os.path.join(self.home, LIB))
        out = self.prevue("show", self.by_name())[1]
        self.assertEqual((out["nextCall"]["tool"], out["thenCall"]["tool"], out["thenCall"]["arguments"]["target"]), ("setup", "warmup", "CardPreview"))

    def test_several_or_no_matches_answer_at_once_without_a_start(self):
        other = self.repo.src(":app", "More.kt")
        Path(other).write_text(SCREEN.format(package="b", name="CardPreview"), encoding="utf-8")
        many = self.prevue("show", self.by_name())[1]
        none = self.prevue("show", self.by_name("Missing"))[1]
        self.assertFalse(os.path.exists(os.path.join(self.home, ".prevue", "servers", "recent-" + P.repo_key(self.repo.root))))
        self.assertEqual((many["outcome"], many["exitCode"]), ("Failed", 1))
        self.assertEqual(sorted(many["candidates"]), ["a.CardsKt.CardPreview", "b.MoreKt.CardPreview"])
        self.assertEqual((none["outcome"], none["exitCode"], "candidates" in none), ("Failed", 1, False))

    def test_the_server_starts_on_the_name_and_the_page_on_the_file(self):
        launcher = mock.Mock(spec=Launcher)
        launcher.preparing.return_value = Path(self.record)
        launcher.doctor.return_value = {"missing": ["server"], "classpath": "/d.json"}, 1
        launcher.seats = mock.Mock()
        launcher.seats.choose.return_value = "9001"
        launcher.run.return_value = {"ok": True}, 0
        Launcher.start_for(launcher, self.file, 7, name="CardPreview", index=1, params={"dark": "yes"})
        self.assertEqual(launcher.run.call_args.args[:2],
                         ("start", {"classpath": "/d.json", "show": "CardPreview#1", "file": self.file, "timeout": 7, "params": {"dark": "yes"}}))


if __name__ == "__main__":
    unittest.main()
