import itertools
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import implement_progress as progress

HEAD = "a" * 40
TARGET = "42@develop@" + HEAD


def completed(**changes):
    record = progress.initial("work", HEAD)
    record.update(dict.fromkeys(progress.SKILLS, "done"))
    record.update(dict.fromkeys(progress.TARGETS, TARGET))
    record.update(changes)
    return record


class Decisions(unittest.TestCase):
    def check(self, record, action, phase, candidates=()):
        result = progress.decide(record, "work", HEAD, False)
        self.assertEqual((result["action"], result["next_phase"], result["ready"], result["candidates"]),
                         (action, phase, phase != record["phase"], list(candidates)))

    def test_합의_코딩_뒤_독립적인_두_후보와_PR_전환(self):
        data = progress.initial("work", HEAD)
        for name in ("plan", "coding"):
            self.check(data, "run", "implement", [name])
            data[name] = "done"
        self.check(data, "run", "implement", ["review", "screen"])
        self.check(dict(data, screen="unverified"), "run", "implement", ["review"])
        self.check(dict(data, review="skipped"), "run", "implement", ["screen"])
        data.update(screen="skipped", review="done")
        self.check(data, "transition", "review")
        self.check(dict(data, phase="review"), "run", "review", ["submit pr"])

    def test_진행_중_실패_차단은_어느_단계에서도_전이하지_않는다(self):
        for phase, skill, state in itertools.product(("implement", "review", "submit"), progress.SKILLS,
                                                     ("running", "failed", "blocked")):
            self.check(completed(phase=phase, **{skill: state}), "reconcile", phase)

    def test_수정_후_기존_근거를_유지한_주석과_화면_동작_변경(self):
        data = completed(phase="review", coding="pending", submit="pending", approved_target="none")
        self.check(data, "transition", "implement")
        data.update(phase="implement", coding="done")
        self.check(data, "transition", "review")
        self.check(dict(data, screen="pending", review="pending"), "run", "implement", ["review", "screen"])

    def test_승인과_CI가_같은_PR과_커밋에_있어야_서밋한다(self):
        self.check(completed(phase="review"), "transition", "submit")
        self.check(completed(phase="submit"), "run", "submit", ["submit merge"])
        self.check(completed(phase="submit", submit="pending"), "transition", "review")
        for stale in ("none", "41@develop@" + HEAD, "42@develop@" + "b" * 40):
            self.check(completed(phase="review", approved_target=stale), "wait", "review")
            self.check(completed(phase="submit", approved_target=stale), "transition", "review")
            self.check(completed(phase="submit", ci_target=stale), "reconcile", "submit")
            self.check(completed(phase="review", pr_target=stale), "reconcile", "review")

    def test_깨진_기록이나_허용하지_않는_생략은_거부한다(self):
        text = "---\n" + "".join(f"{k}: {v}\n" for k, v in completed().items()) + "---\n본문"
        self.assertEqual(progress.parse(text), completed())
        for invalid in ("coding: skipped", "coding: done\nhead: x", "plan: done", "coding: unverified", ""):
            with self.assertRaises(ValueError):
                progress.parse(text.replace("coding: done", invalid))
        with self.assertRaises(ValueError):
            progress.parse(text.replace("@develop@", "@main@"))


class Worktree(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.git("init", "-q", "-b", "work")
        self.git("commit", "-qm", "base", "--allow-empty")
        self.head = self.git("rev-parse", "HEAD")
        self.file = self.root / progress.RECORD
        self.file.parent.mkdir(parents=True)

    def git(self, *args):
        return subprocess.check_output(["git", "-c", "user.name=Test", "-c", "user.email=test@example.org",
                                        "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", *args],
                                       cwd=self.root, text=True).strip()

    def command(self, *args):
        return subprocess.check_output([sys.executable, progress.__file__, *args], cwd=self.root, text=True)

    def test_재개는_기존_기록을_덮어쓰지_않고_Git과_대조한다(self):
        legacy = self.file.with_name("work.md")
        legacy.write_text("기존 리뷰 근거")
        template = self.command("--template")
        self.assertFalse(self.file.exists())
        self.assertEqual(legacy.read_text(), "기존 리뷰 근거")
        self.file.write_text(template)
        self.assertEqual(json.loads(self.command())["candidates"], ["plan"])
        evidence = template.replace("coding: pending", "coding: done").replace("plan: pending", "plan: done")
        self.file.write_text(evidence)
        self.assertEqual(json.loads(self.command())["action"], "reconcile")
        self.git("add", ".")
        self.git("commit", "-qm", "next")
        self.assertEqual(json.loads(self.command())["action"], "reconcile")
        self.git("switch", "-qc", "another")
        self.assertEqual(json.loads(self.command())["action"], "stop")
        self.assertEqual(self.file.read_text(), evidence)

    def test_푸시와_PR_갱신_사이에_중단해도_같은_PR을_찾는다(self):
        pr = dict(number=42, state="OPEN", headRefName="work", headRefOid=self.head, baseRefName="develop",
                  isCrossRepository=False, body="이전 본문")
        remote = self.root / "remote.git"
        self.git("init", "--bare", "-q", str(remote))
        self.git("remote", "add", "origin", str(remote))
        original = progress.read

        def lookup(*args):
            if args[0] == "gh":
                self.assertEqual(args[1:3], ("pr", "list"))
                return json.dumps(prs)
            return original("git", "-C", str(self.root), *args[1:])

        with patch.object(progress, "read", side_effect=lookup):
            prs = []
            self.assertEqual(progress.status("work", self.head)["action"], "push")
            self.git("push", "-q", "origin", "work")
            self.assertEqual(progress.status("work", self.head)["action"], "create")
            prs.append(pr)
            self.assertEqual(progress.status("work", self.head)["action"], "compare")
            self.git("commit", "-qm", "fix", "--allow-empty")
            new = self.git("rev-parse", "HEAD")
            self.assertEqual(progress.status("work", new)["action"], "push")
            self.git("push", "-q", "origin", "work")
            self.assertEqual(progress.status("work", new)["action"], "reconcile")
            pr["headRefOid"] = new
            self.assertEqual(progress.status("work", new)["pr"]["body"], "이전 본문")
            with self.assertRaises(subprocess.CalledProcessError):
                progress.status("work", self.head)
            for state, action in (("MERGED", "cleanup"), ("CLOSED", "stop")):
                pr["state"] = state
                self.assertEqual(progress.status("work", new)["action"], action)
            pr["baseRefName"] = "main"
            with self.assertRaises(ValueError):
                progress.status("work", new)
            prs.append(pr)
            with self.assertRaises(ValueError):
                progress.status("work", new)


class SkillPaths(unittest.TestCase):
    def test_세_CLI의_공통_도구와_문서_링크(self):
        for folder in (".claude", ".agents", ".agent"):
            skills = ROOT / folder / "skills"
            for name in ("implement", "plan", "coding", "screen", "submit"):
                doc = skills / name / "SKILL.md"
                self.assertIn(f"name: {name}\n", doc.read_text())
                for page in doc.parent.rglob("*.md"):
                    for link in re.findall(r"\]\(([^)]+\.md)\)", page.read_text()):
                        self.assertTrue((page.parent / link).is_file(), (page, link))
            guide = (skills / "implement/progress.md").read_text()
            self.assertIn("python3 tools/implement_progress.py", guide)
            self.assertIn(str(progress.RECORD), guide)
