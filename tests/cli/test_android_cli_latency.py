"""tools/android_cli_latency.py — 새 결과 판정, Gradle 기록 읽기, 트리를 읽은 호출 가르기. 실행: python3 -m unittest discover -s tests/cli"""

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "tools"))
import android_cli_latency as A  # noqa: E402

NEW, OLD, TREE, OLD_TREE = "new", "old", "tree", "old-tree"


def command(done=4000, code=0, images=(NEW,), trees=()):
    return {"args": ["preview", "render", "--daemon"], "at": done - 900, "done": done, "code": code, "reused": True, "gradleMs": 800, "executed": 2,
            "images": dict(enumerate(images)), "trees": dict(enumerate(trees))}


def call(done=5000, images=(), tree=False, name="Read"):
    return {"name": name, "at": done - 100, "done": done, "failed": False, "imageShas": list(images), "tree": tree}


def row(layer="script", **changes):
    base = dict(type="sample", layer=layer, tool="android", condition="daemon", kind="padding", n=1, load=1, request=1000, save=3000, finished=9000,
                calls=[command()], reference={"images": [NEW], "trees": [TREE]}, before={"images": [OLD], "trees": [OLD_TREE]})
    if layer == "agent":
        base.update(calls=[call(images=[NEW])], commands=[command()])
    return dict(base, **changes)


class JudgedTest(unittest.TestCase):
    def test_only_prevue_script_samples_are_split_by_client(self):
        groups = A.grouped([row(tool="prevue"), row(tool="prevue", client="sdk-subprocess"), row(), row("agent", tool="prevue")])
        self.assertEqual({key[0] for key in groups}, {"script · cli", "script · sdk-subprocess", "script", "agent"})

    def test_script_ends_when_the_command_hands_over_the_new_result(self):
        seen = A.judged(row())
        self.assertEqual((seen["requestToResult"], seen["saveToResult"], seen["evidence"], seen["problems"]), (3000, 1000, "image", []))

    def test_old_picture_is_a_problem_and_has_no_time(self):
        seen = A.judged(row(calls=[command(images=[OLD])]))
        self.assertEqual((seen["saveToResult"], seen["problems"]), (None, ["옛 결과를 받음"]))

    def test_one_old_card_among_new_ones_is_a_problem(self):
        self.assertEqual(A.judged(row(calls=[command(images=[NEW, OLD])]))["problems"], ["옛 결과를 받음"])

    def test_old_tree_is_a_problem(self):
        self.assertEqual(A.judged(row(calls=[command(images=[], trees=[OLD_TREE])]))["problems"], ["옛 결과를 받음"])
        self.assertEqual(A.judged(row(calls=[command(images=[], trees=[TREE])]))["evidence"], "tree")

    def test_failed_command_is_no_result(self):
        self.assertEqual(A.judged(row(calls=[command(), command(code=1)]))["problems"], ["새 결과를 못 받음"])

    def test_edit_that_changes_nothing_is_a_problem(self):
        self.assertEqual(A.judged(row(before={"images": [NEW], "trees": [TREE]}))["problems"], ["그림이 안 바뀜"])

    def test_agent_counts_from_reading_the_picture_not_from_drawing_it(self):
        seen = A.judged(row("agent", calls=[call(4100, name="Bash"), call(6000, [NEW])]))
        self.assertEqual((seen["requestToResult"], seen["evidence"]), (5000, "image"))

    def test_agent_picture_read_before_the_last_save_does_not_count(self):
        self.assertEqual(A.judged(row("agent", save=5500))["problems"], ["새 결과를 못 받음"])

    def test_agent_tree_is_fresh_only_when_the_last_drawn_tree_is(self):
        reads = [call(5000, tree=True, name="Bash")]
        fresh = A.judged(row("agent", calls=reads, commands=[command(images=[], trees=[TREE])]))
        self.assertEqual((fresh["requestToResult"], fresh["evidence"], fresh["problems"]), (4000, "tree", []))
        for commands in ([command(images=[], trees=[OLD_TREE])], [command(done=2900, images=[], trees=[TREE])], []):
            self.assertEqual(A.judged(row("agent", calls=reads, commands=commands))["problems"], ["옛 결과를 받음"])

    def test_old_tree_file_read_after_drawing_a_new_one_is_old(self):
        commands = [dict(command(done=2000), images={}, trees={"/a/t.json": OLD_TREE}), dict(command(), images={}, trees={"/b/t.json": TREE})]
        for path, problems in (("/a/t.json", ["옛 결과를 받음"]), ("/b/t.json", [])):
            reads = [dict(call(5000, tree=True, name="Bash"), input=f"jq . {path}")]
            self.assertEqual(A.judged(row("agent", calls=reads, commands=commands))["problems"], problems)

    def test_sample_that_slept_is_a_problem(self):
        self.assertEqual(A.judged(row(sleptMs=300000))["problems"], ["재는 동안 잠듦"])

    def test_edit_named_by_a_spec_must_change_the_picture_too(self):
        self.assertEqual(A.judged(row(kind="spacing", before={"images": [NEW], "trees": []}))["problems"], ["그림이 안 바뀜"])

    def test_earlier_of_picture_and_tree_wins_and_both_are_kept(self):
        seen = A.judged(row("agent", calls=[call(5000, tree=True, name="Bash"), call(6000, [NEW])], commands=[command(trees=[TREE])]))
        self.assertEqual((seen["evidence"], seen["kinds"]), ("tree", ["image", "tree"]))


class ReadingTest(unittest.TestCase):
    def test_gradle_time_units(self):
        for said, ms in (("936ms", 936), ("1.26s", 1260), ("2m 5s", 125000), ("1h 1m 1s", 3661000)):
            self.assertEqual(A.build_log(f"Gradle build (:a:b) completed in {said}")["gradleMs"], ms)

    def test_gradle_tasks_that_ran(self):
        text = ("> Task :a:compile\n> Task :a:up UP-TO-DATE\n> Task :a:none NO-SOURCE\n> Task :a:cached FROM-CACHE\n\nBUILD SUCCESSFUL in 1s\n"
                "59 actionable tasks: 2 executed, 1 from cache, 56 up-to-date\n")
        seen = A.build_log(text)
        self.assertEqual((seen["ok"], seen["executed"], seen["tasks"], seen["ran"]), (True, 2, 59, [":a:compile", ":a:cached"]))

    def test_outputs_with_spaces_in_both_formats(self):
        with tempfile.TemporaryDirectory() as folder:
            image, tree = Path(folder, "S_음료 상세_0.png"), Path(folder, "S_음료 상세_0.json")
            image.write_bytes(b"png")
            tree.write_text("{}")
            told = json.dumps({"results": [{"imagePath": str(image), "componentTreePath": str(tree)}]}, indent=2, ensure_ascii=False)
            for said in (told, f"Build log: /x/b.log\n{image}\n{tree}\n"):
                images, trees = A.outputs(said, 0)
                self.assertEqual((list(images), list(trees)), ([str(image)], [str(tree)]))
            self.assertEqual(A.outputs(told, 1e14), ({}, {}))

    def test_tree_digest_ignores_key_order_only(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder, "t.json")
            seen = []
            for text in ('{"a": 1, "b": [1, 2]}', '{"b": [1, 2], "a": 1}', '{"a": 1, "b": [2, 1]}'):
                path.write_text(text)
                seen.append(A.tree_digest(path))
        self.assertEqual((seen[0] == seen[1], seen[0] == seen[2]), (True, False))

    def test_reading_a_tree_is_not_the_same_as_drawing_it(self):
        listed = '{"results": [{"componentTreePath": "/o/a.json"}]}'
        self.assertFalse(A.reads_tree("Bash", '{"command": "android preview render :a --component-tree --format=json"}', listed))
        self.assertTrue(A.reads_tree("Bash", '{"command": "jq .components /o/a.json"}', "[1]"))
        self.assertFalse(A.reads_tree("Bash", '{"command": "ls /o/*.json"}', "/o/a.json"))
        self.assertFalse(A.reads_tree("Bash", '{"command": "cat /o/list.json"}', listed))
        self.assertFalse(A.reads_tree("Bash", '{"command": "android preview render :a --component-tree --format=json | jq -r .results[].imagePath"}', "/o/a.png"))
        self.assertTrue(A.reads_tree("Bash", '{"command": "grep -n Text /o/a.json"}', '"name": "Text"'))
        self.assertTrue(A.reads_tree("Read", '{"file_path": "/o/a.json"}', '1\t"sourceLocation": {'))
        self.assertFalse(A.reads_tree("Read", '{"file_path": "/o/Screen.kt"}', "fun A()"))

    def test_preview_names_of_a_file(self):
        text = "@Preview\n@Composable\nprivate fun A() {}\n\nfun other() {}\n\n@Preview(\n    a = 1,\n)\n@Preview(b = 2)\n@Composable\nfun B() {}\n"
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder, "Some.kt")
            path.write_text(text)
            self.assertEqual(A.previews_in(path), [A.PACKAGE + "SomeKt.A", A.PACKAGE + "SomeKt.B"])


class BorrowedTest(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        place, A.PLACE = A.PLACE, Path(self.folder.name, "place")
        self.addCleanup(setattr, A, "PLACE", place)
        self.path = Path(self.folder.name, "S.kt")
        self.path.write_bytes(b"a = 1\r\nb = 2\r\n")

    def test_gives_back_the_same_bytes(self):
        file = A.Borrowed(self.path)
        file.put(A.edited(file.origin, {"x": ["a = 1", "a = 9"]})["x"][1])
        self.assertEqual(self.path.read_bytes(), b"a = 9\r\nb = 2\r\n")
        file.put(file.origin)
        self.assertEqual((self.path.read_bytes(), file.backup.read_bytes()), (file.origin, file.origin))

    def test_does_not_write_over_someone_elses_edit(self):
        file = A.Borrowed(self.path)
        self.path.write_bytes(b"mine")
        with self.assertRaises(SystemExit):
            file.put(b"tool")
        self.assertFalse(file.give_back())
        self.assertEqual(self.path.read_bytes(), b"mine")


class EditTest(unittest.TestCase):
    def test_new_string_is_added_next_to_the_old_one_and_used(self):
        values = f"<resources>\n    {A.E.SIZE % 'Size'}\n</resources>"
        added = A.strings_with(values, "Size", "fresh")
        self.assertIn(A.E.SIZE % "Size", added)
        self.assertIn('<string name="fresh">Cup size</string>', added)

    def test_prevue_agent_turn_takes_the_same_judgement(self):
        raw = {"request": 1000, "finished": 9000, "saves": [{"at": 3000}], "cards": [{"ok": True, "sha": NEW, "thumbSha": "thumb"}], "before": [OLD],
               "calls": [call(4400, ["thumb"])], "cost": 1}
        seen = A.judged(A.prevue_row(json.loads(json.dumps({"raw": raw, "kind": "text", "n": 1, "load": 1, "at": {"shown": 4050}}))))
        self.assertEqual((seen["requestToResult"], seen["saveToShown"], seen["problems"]), (3400, 1050, []))
        self.assertEqual(A.judged(A.prevue_row({"raw": raw, "kind": "text", "n": 1, "load": 1, "sleptMs": 5000, "at": {"shown": 4050}}))["problems"],
                         ["재는 동안 잠듦"])
        raw["cards"].append({"ok": False, "sha": None})
        self.assertEqual(A.judged(A.prevue_row({"raw": raw, "kind": "text", "n": 1, "load": 1, "at": {"shown": 4050}}))["problems"], ["렌더 실패"])


if __name__ == "__main__":
    unittest.main()
