"""tools/ci_wait.py — 작업 PR 의 CI 를 한 번에 기다려 판정한다. 실행: python3 -m unittest discover -s tests/cli

PATH 앞에 가짜 gh · git 을 끼워 응답을 차례로 돌려준다. 응답은 "<첫 두 인자>"마다 목록이고, 다 쓰면 마지막 것을 되풀이한다.
"""

import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "tools"))
import ci_wait  # noqa: E402

FAKE_GH = """#!/usr/bin/env python3
import json, os, sys
d = os.environ["FAKE_GH_DIR"]
key = " ".join(sys.argv[1:3])
with open(os.path.join(d, "calls"), "a") as f:
    f.write(" ".join(sys.argv[1:]) + "\\n")
with open(os.path.join(d, "script.json")) as f:
    script = json.load(f)
seen_path = os.path.join(d, "seen.json")
seen = {}
if os.path.exists(seen_path):
    with open(seen_path) as f:
        seen = json.load(f)
replies = script.get(key) or [{"code": 1, "err": "no reply for " + key}]
n = seen.get(key, 0)
seen[key] = n + 1
with open(seen_path, "w") as f:
    json.dump(seen, f)
r = replies[min(n, len(replies) - 1)]
out = r.get("out", "")
sys.stdout.write(out if isinstance(out, str) else json.dumps(out))
sys.stderr.write(r.get("err", ""))
sys.exit(r.get("code", 0))
"""

SHA = "a" * 40
OPEN = {"state": "OPEN", "mergeable": "MERGEABLE", "headRefOid": SHA, "headRefName": "work"}
RUN = [{"databaseId": 77}]
PASS = [{"name": "CI result", "bucket": "pass", "link": "https://ci/77"}]
FAIL = [{"name": "CI result", "bucket": "fail", "link": "https://ci/77"}]
JOBS = {"status": "completed", "attempt": 1, "url": "https://run/77", "jobs": [
    {"name": "Every PR / Static checks", "databaseId": 5, "conclusion": "failure",
     "steps": [{"name": "Kotlin lint", "conclusion": "failure"}]},
    {"name": "Every PR / Unit tests", "databaseId": 6, "conclusion": "cancelled", "steps": []},
    {"name": "CI result", "databaseId": 7, "conclusion": "failure", "steps": []},
]}
CANCELLED_JOBS = {"status": "completed", "attempt": 1, "url": "https://run/46579927029", "jobs": [
    {"name": "Every PR / Unit tests", "databaseId": 11, "conclusion": "cancelled",
     "steps": [{"name": "Set up job", "conclusion": "success"}, {"name": "Server unit tests", "conclusion": "failure"},
               {"name": "Cancel the run, this job failed", "conclusion": "success"}]},
    {"name": "Every PR / Integration · render", "databaseId": 12, "conclusion": "cancelled",
     "steps": [{"name": "Integration tests", "conclusion": "cancelled"},
               {"name": "Check that the tests actually ran", "conclusion": "failure"}]},
    {"name": "Every PR / Static checks", "databaseId": 13, "conclusion": "cancelled",
     "steps": [{"name": "Kotlin lint", "conclusion": "cancelled"}]},
    {"name": "Every PR / Integration · viewer UI", "databaseId": 14, "conclusion": "success", "steps": []},
    {"name": "CI result", "databaseId": 15, "conclusion": "failure",
     "steps": [{"name": "Check that every job that had to run passed", "conclusion": "failure"}]},
]}
UNIT_LOG = ("BrowserPresenterTest > 프리뷰 파일 목록이 바뀐 알림은 상태를 다시 짓지 않는다() FAILED\n"
            "##[error]Process completed with exit code 1.\n")
RATE_LIMITED = {"code": 1, "err": "HTTP 403: API rate limit exceeded for user ID 1."}
SPENT = {"out": {"resources": {"core": {"remaining": 0, "reset": 1}, "graphql": {"remaining": 4000, "reset": 1}}}}
LOG = ("2026-11-18T03:45:36.1Z \x1b[31mReceived status code 429 from server: Too Many Requests\x1b[0m\n"
       "2026-11-18T03:45:36.2Z ##[error]Process completed with exit code 2.\n"
       "2026-11-18T03:45:36.5Z Cleaning up orphan processes\n")


class CiWait(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        for name in ("gh", "git"):
            path = os.path.join(self.tmp.name, name)
            with open(path, "w") as f:
                f.write(FAKE_GH)
            os.chmod(path, 0o755)
        env = {"PATH": self.tmp.name + os.pathsep + os.environ["PATH"], "FAKE_GH_DIR": self.tmp.name}
        self.old = {k: os.environ.get(k) for k in env}
        os.environ.update(env)
        self.addCleanup(self.restore)

    def restore(self):
        for k, v in self.old.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    def run_with(self, script, *args):
        for stale in ("seen.json", "calls"):
            if os.path.exists(os.path.join(self.tmp.name, stale)):
                os.remove(os.path.join(self.tmp.name, stale))
        script = {"api --jq": [{"out": SHA}], "run view": [{"out": {"status": "completed"}}], **script}
        with open(os.path.join(self.tmp.name, "script.json"), "w") as f:
            json.dump(script, f)
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            code = ci_wait.main(["42", "--poll", "0", *args])
        return code, out.getvalue() + err.getvalue()

    def calls(self):
        path = os.path.join(self.tmp.name, "calls")
        if not os.path.exists(path):
            return []
        with open(path) as f:
            return f.read().splitlines()

    def test_초록이면_0_이고_판정_링크를_찍는다(self):
        code, out = self.run_with({"pr view": [{"out": OPEN}], "run list": [{"out": RUN}],
                                   "pr checks": [{"out": PASS}]})
        self.assertEqual(code, 0)
        self.assertIn("https://ci/77", out)

    def test_run_이_끝날_때까지_기다린_뒤에_필수_체크를_본다(self):
        self.run_with({"pr view": [{"out": OPEN}], "run list": [{"out": RUN}],
                       "run view": [{"out": {"status": "in_progress"}}, {"out": {"status": "completed"}}],
                       "pr checks": [{"out": PASS}]})
        calls = self.calls()
        done = [i for i, c in enumerate(calls) if c.startswith("run view 77")][1]
        checks = next(i for i, c in enumerate(calls) if c.startswith("pr checks 42 --json"))
        self.assertLess(done, checks)

    def test_run_이_도는_사이_충돌로_바뀌면_run_이_끝나기를_기다리지_않고_2(self):
        conflicting = {"out": dict(OPEN, mergeable="CONFLICTING")}
        code, out = self.run_with({"pr view": [{"out": OPEN}, conflicting], "run list": [{"out": RUN}],
                                   "run view": [{"out": {"status": "in_progress"}}]})
        self.assertEqual(code, 2)
        self.assertIn("CONFLICTING", out)
        self.assertEqual(len([c for c in self.calls() if c.startswith("pr view")]), 1 + ci_wait.CONFLICT_READS)
        self.assertFalse([c for c in self.calls() if c.startswith("pr checks")])

    def test_충돌이_네_번_연달아_나오면_run_을_찾지_않고_2(self):
        code, out = self.run_with({"pr view": [{"out": dict(OPEN, mergeable="CONFLICTING")}]})
        self.assertEqual(code, 2)
        self.assertIn("CONFLICTING", out)
        self.assertEqual(len([c for c in self.calls() if c.startswith("pr view")]), 4)
        self.assertFalse([c for c in self.calls() if c.startswith("run ")])

    def test_충돌을_한_번_읽은_뒤_MERGEABLE_이면_충돌로_보지_않고_기다린다(self):
        code, _ = self.run_with({"pr view": [{"out": dict(OPEN, mergeable="CONFLICTING")}, {"out": OPEN}],
                                 "run list": [{"out": RUN}], "pr checks": [{"out": PASS}]})
        self.assertEqual(code, 0)

    def test_mergeable_이_UNKNOWN_이면_다시_묻고_정해진_값으로_간다(self):
        code, _ = self.run_with({"pr view": [{"out": dict(OPEN, mergeable="UNKNOWN")},
                                             {"out": dict(OPEN, mergeable="CONFLICTING")}]})
        self.assertEqual(code, 2)

    # 지킬 것: run 을 기다리는 사이 충돌로 바뀌면 run 이 영영 안 뜬다 — 상한까지 헛돌지 않는다
    def test_run_을_기다리는_사이_충돌로_바뀌면_2(self):
        code, _ = self.run_with({"pr view": [{"out": OPEN}, {"out": dict(OPEN, mergeable="CONFLICTING")}],
                                 "run list": [{"out": []}]}, "--appear-timeout", "60")
        self.assertEqual(code, 2)

    def test_상한_안에_run_이_없으면_3(self):
        code, out = self.run_with({"pr view": [{"out": OPEN}], "run list": [{"out": []}]},
                                  "--appear-timeout", "0")
        self.assertEqual(code, 3)
        self.assertIn("run 없음", out)

    def test_run_이_늦게_생기면_그_run_을_기다린다(self):
        code, _ = self.run_with({"pr view": [{"out": OPEN}], "run list": [{"out": []}, {"out": RUN}],
                                 "pr checks": [{"out": PASS}]}, "--appear-timeout", "60")
        self.assertEqual(code, 0)

    def test_실패면_1_이고_원인_job_의_스텝과_오류_앞_로그를_ANSI_없이_찍는다(self):
        code, out = self.run_with({"pr view": [{"out": OPEN}], "run list": [{"out": RUN}],
                                   "pr checks": [{"out": FAIL, "code": 1}],
                                   "run view": [{"out": JOBS}], "api --allow-escape-sequences": [{"out": LOG}]})
        self.assertEqual(code, 1)
        self.assertIn("attempt 1", out)
        self.assertIn("Every PR / Static checks — 실패 스텝: Kotlin lint", out)
        self.assertIn("Received status code 429", out)
        self.assertNotIn("\x1b", out)
        self.assertNotIn("Cleaning up", out)
        # CI result 는 다른 job 의 실패를 옮길 뿐이라 로그를 읽지 않는다
        self.assertEqual([c for c in self.calls() if c.startswith("api --allow")],
                         ["api --allow-escape-sequences repos/{owner}/{repo}/actions/jobs/5/logs"])

    def test_스스로_취소된_run_은_처음_실패한_스텝의_job_을_원인으로_먼저_보이고_피해_job_은_이름만(self):
        code, out = self.run_with({"pr view": [{"out": OPEN}], "run list": [{"out": RUN}],
                                   "pr checks": [{"out": FAIL}],
                                   "run view": [{"out": CANCELLED_JOBS}],
                                   "api --allow-escape-sequences": [{"out": UNIT_LOG}]})
        self.assertEqual(code, 1)
        self.assertIn("Every PR / Unit tests — 실패 스텝: Server unit tests", out)
        self.assertIn("BrowserPresenterTest", out)
        self.assertIn("취소만 당함: Every PR / Integration · render, Every PR / Static checks", out)
        self.assertLess(out.index("BrowserPresenterTest"), out.index("취소만 당함"))
        self.assertEqual([c for c in self.calls() if c.startswith("api --allow")],
                         ["api --allow-escape-sequences repos/{owner}/{repo}/actions/jobs/11/logs"])

    def test_결론이_failure_인_job_은_스텝을_몰라도_원인으로_로그를_받는다(self):
        jobs = dict(CANCELLED_JOBS, jobs=[dict(j, conclusion="failure", steps=[]) if j["databaseId"] == 13 else j
                                          for j in CANCELLED_JOBS["jobs"]])
        code, out = self.run_with({"pr view": [{"out": OPEN}], "run list": [{"out": RUN}],
                                   "pr checks": [{"out": FAIL}], "run view": [{"out": jobs}],
                                   "api --allow-escape-sequences": [{"out": UNIT_LOG}]})
        self.assertEqual(code, 1)
        self.assertIn("## Every PR / Static checks — 실패 스텝: (모름)", out)
        self.assertIn("취소만 당함: Every PR / Integration · render\n", out + "\n")
        self.assertEqual(len([c for c in self.calls() if c.startswith("api --allow")]), 2)

    def test_API_한도면_재설정_시각을_찍고_기다렸다_이어_간다(self):
        code, out = self.run_with({"pr view": [{"out": OPEN}], "run list": [RATE_LIMITED, {"out": RUN}],
                                   "api rate_limit": [SPENT], "pr checks": [{"out": PASS}]})
        self.assertEqual(code, 0)
        self.assertIn("API 한도 — core 재설정", out)

    def test_run_상태를_읽다_API_한도에_걸리면_체크_없음이_아니라_다시_읽는다(self):
        code, out = self.run_with({"pr view": [{"out": OPEN}], "run list": [{"out": RUN}], "api rate_limit": [SPENT],
                                   "run view": [RATE_LIMITED, {"out": {"status": "completed"}}],
                                   "pr checks": [{"out": PASS}]})
        self.assertEqual(code, 0)
        self.assertNotIn("체크 없음", out)
        self.assertEqual(len([c for c in self.calls() if c.startswith("run view")]), 2)

    def test_API_한도가_계속되면_한도_사유로_4(self):
        code, out = self.run_with({"pr view": [{"out": OPEN}], "run list": [RATE_LIMITED], "api rate_limit": [SPENT]})
        self.assertEqual(code, 4)
        self.assertIn("API 한도", out)
        self.assertEqual(len([c for c in self.calls() if c.startswith("run list")]), ci_wait.RATE_LIMIT_RETRIES + 1)

    def test_재설정_시각이_없는_2차_한도면_정해진_만큼_쉬고_다시_한다(self):
        self.addCleanup(setattr, ci_wait, "SECONDARY_WAIT", ci_wait.SECONDARY_WAIT)
        ci_wait.SECONDARY_WAIT = 0
        secondary = {"code": 1, "err": "HTTP 403: You have exceeded a secondary rate limit."}
        code, out = self.run_with({"pr view": [{"out": OPEN}], "run list": [secondary, {"out": RUN}],
                                   "api rate_limit": [{"out": {"resources": {"core": {"remaining": 10, "reset": 1}}}}],
                                   "pr checks": [{"out": PASS}]})
        self.assertEqual(code, 0)
        self.assertIn("2차 한도", out)

    def test_run_이_끝나도_필수_체크가_상한까지_없거나_대기_중이면_실패가_아니라_4(self):
        for checks in ({"code": 1, "err": "no required checks reported"},
                       {"code": 8, "out": [dict(FAIL[0], bucket="pending")]}):
            with self.subTest(checks=checks):
                code, out = self.run_with({"pr view": [{"out": OPEN}], "run list": [{"out": RUN}],
                                           "pr checks": [checks]},
                                          "--appear-timeout", "0")
                self.assertEqual(code, 4)
                self.assertIn("판정이 아직 없다", out)

    def test_run_이_끝난_뒤_필수_체크가_없거나_대기_중이다가_붙으면_그_판정을_낸다(self):
        for checks in ({"code": 1, "err": "no required checks reported"},
                       {"code": 8, "out": [dict(FAIL[0], bucket="pending")]}):
            with self.subTest(checks=checks):
                code, _ = self.run_with({"pr view": [{"out": OPEN}], "run list": [{"out": RUN}],
                                         "pr checks": [checks, {"out": PASS}]}, "--appear-timeout", "60")
                self.assertEqual(code, 0)

    def test_run_이_도는_동안_간격마다_run_상태와_충돌을_함께_본다(self):
        code, _ = self.run_with({"pr view": [{"out": OPEN}], "run list": [{"out": RUN}],
                                 "run view": [{"out": {"status": "in_progress"}}] * 3 + [{"out": {"status": "completed"}}],
                                 "pr checks": [{"out": PASS}]})
        self.assertEqual(code, 0)
        calls = self.calls()
        views = [i for i, c in enumerate(calls) if c.startswith("run view 77")]
        self.assertEqual(len(views), 4)
        for a, b in zip(views, views[1:]):
            self.assertTrue(any(c.startswith("pr view 42") for c in calls[a:b]))

    def test_PR_head_가_브랜치_head_에_끝내_못_따라오면_run_을_찾지_않고_9(self):
        code, out = self.run_with({"pr view": [{"out": OPEN}], "api --jq": [{"out": "b" * 40}]})
        self.assertEqual(code, 9)
        self.assertIn("head aaaaaaaa", out)
        self.assertIn("브랜치 bbbbbbbb", out)
        self.assertIn("빈 커밋", out)
        self.assertFalse([c for c in self.calls() if c.startswith("run ")])

    def test_PR_head_가_잠시_뒤_브랜치_head_를_따라오면_기다린다(self):
        code, _ = self.run_with({"pr view": [{"out": OPEN}], "api --jq": [{"out": "b" * 40}, {"out": SHA}],
                                 "run list": [{"out": RUN}], "pr checks": [{"out": PASS}]})
        self.assertEqual(code, 0)

    def test_초록_직전에_PR_head_가_브랜치_head_와_다르면_초록을_내지_않고_9(self):
        code, out = self.run_with({"pr view": [{"out": OPEN}], "api --jq": [{"out": SHA}, {"out": "b" * 40}],
                                   "run list": [{"out": RUN}], "pr checks": [{"out": PASS}]})
        self.assertEqual(code, 9)
        self.assertNotIn("초록", out)

    def test_PR_브랜치를_체크아웃한_로컬_HEAD_가_다르면_9(self):
        code, out = self.run_with({"pr view": [{"out": OPEN}], "symbolic-ref --short": [{"out": "work\n"}],
                                   "rev-parse HEAD": [{"out": "c" * 40 + "\n"}]})
        self.assertEqual(code, 9)
        self.assertIn("로컬 cccccccc", out)
        self.assertIn("밀지 않았으면", out)

    def test_다른_브랜치를_체크아웃했으면_로컬_HEAD_를_대조하지_않는다(self):
        code, _ = self.run_with({"pr view": [{"out": OPEN}], "symbolic-ref --short": [{"out": "other\n"}],
                                 "rev-parse HEAD": [{"out": "c" * 40 + "\n"}], "run list": [{"out": RUN}],
                                 "pr checks": [{"out": PASS}]})
        self.assertEqual(code, 0)

    def test_기다리는_사이_head_가_바뀌면_새_head_를_다시_기다린다(self):
        new = dict(OPEN, headRefOid="b" * 40)
        code, _ = self.run_with({"pr view": [{"out": OPEN}, {"out": new}], "api --jq": [{"out": SHA}, {"out": "b" * 40}],
                                 "run list": [{"out": RUN}], "pr checks": [{"out": PASS}]})
        self.assertEqual(code, 0)
        self.assertEqual(len([c for c in self.calls() if c.startswith("run view 77")]), 2)

    def test_판정을_기다리는_사이_head_가_바뀌면_상한까지_기다리지_않고_새_head_를_기다린다(self):
        new = dict(OPEN, headRefOid="b" * 40)
        code, _ = self.run_with({"pr view": [{"out": OPEN}, {"out": OPEN}, {"out": new}],
                                 "api --jq": [{"out": SHA}, {"out": "b" * 40}], "run list": [{"out": RUN}],
                                 "pr checks": [{"out": [dict(PASS[0], bucket="pending")]}] * 3 + [{"out": PASS}]},
                                "--appear-timeout", "60")
        self.assertEqual(code, 0)
        calls = self.calls()
        views = [i for i, c in enumerate(calls) if c.startswith("run view 77")]
        self.assertEqual(len(views), 2)
        self.assertEqual(len([c for c in calls[views[0]:views[1]] if c.startswith("pr checks")]), 1)

    def test_gh_가_실패하면_4(self):
        code, out = self.run_with({"pr view": [{"code": 1, "err": "HTTP 502"}]})
        self.assertEqual(code, 4)
        self.assertIn("HTTP 502", out)

    def test_닫힌_PR_이면_4(self):
        code, _ = self.run_with({"pr view": [{"out": dict(OPEN, state="MERGED")}]})
        self.assertEqual(code, 4)

    def review_view(self, state="OPEN", reviews=()):
        return {"out": {"state": state, "headRefOid": SHA, "baseRefName": "develop",
                        "mergeable": "MERGEABLE", "reviews": list(reviews)}}

    def review(self, login, state, oid=SHA, at="2026-12-03T01:00:00Z"):
        return {"author": {"login": login}, "state": state, "submittedAt": at, "commit": {"oid": oid}}

    def test_until_approved_는_초록_뒤_head_에_approve_가_생기면_5(self):
        code, out = self.run_with({"pr view": [self.review_view(), {"out": OPEN}, {"out": OPEN}, {"out": OPEN}, self.review_view(),
                                               self.review_view(reviews=[self.review("me", "APPROVED")])],
                                   "run list": [{"out": RUN}], "pr checks": [{"out": PASS}]},
                                  "--until-approved")
        self.assertEqual(code, 5)
        self.assertIn("https://ci/77", out)

    def until_green(self, *after):
        return [self.review_view(), {"out": OPEN}, {"out": OPEN}, {"out": OPEN}, *after]

    def test_until_approved_는_approve_를_기다리는_사이_충돌로_바뀌면_2(self):
        conflicting = {"out": dict(self.review_view()["out"], mergeable="CONFLICTING")}
        code, out = self.run_with({"pr view": self.until_green(self.review_view(), conflicting),
                                   "run list": [{"out": RUN}], "pr checks": [{"out": PASS}]}, "--until-approved")
        self.assertEqual(code, 2)
        self.assertIn("CONFLICTING", out)
        self.assertEqual(len([c for c in self.calls() if c.startswith("pr view")]), 4 + 1 + ci_wait.CONFLICT_READS)

    def test_until_approved_는_충돌이_끊기면_다시_네_번을_센다(self):
        conflicting = {"out": dict(self.review_view()["out"], mergeable="CONFLICTING")}
        unknown = {"out": dict(self.review_view()["out"], mergeable="UNKNOWN")}
        approved = self.review_view(reviews=[self.review("me", "APPROVED")])
        code, _ = self.run_with({"pr view": self.until_green(conflicting, conflicting, conflicting, unknown,
                                                             conflicting, conflicting, conflicting, approved),
                                 "run list": [{"out": RUN}], "pr checks": [{"out": PASS}]}, "--until-approved")
        self.assertEqual(code, 5)

    def test_until_approved_는_충돌이어도_머지_닫힘_판정이_먼저다(self):
        for state, want in (("MERGED", 6), ("CLOSED", 7)):
            with self.subTest(state=state):
                ended = {"out": dict(self.review_view(state=state)["out"], mergeable="CONFLICTING")}
                code, _ = self.run_with({"pr view": self.until_green(ended), "run list": [{"out": RUN}],
                                         "pr checks": [{"out": PASS}]}, "--until-approved")
                self.assertEqual(code, want)

    def test_머지_직전_대기_없이_현재_승인과_CI를_대조한다(self):
        approved = self.review_view(reviews=[self.review("me", "APPROVED")])
        dismissed = self.review_view(reviews=[self.review("me", "DISMISSED")])
        requested = self.review_view(reviews=[self.review("me", "CHANGES_REQUESTED")])
        for view, checks, expected, want in (
                (approved, PASS, SHA, 5), (approved, PASS, "b" * 40, 9), (approved, FAIL, SHA, 10),
                (approved, [], SHA, 10), (dismissed, PASS, SHA, 10), (self.review_view(), PASS, SHA, 10),
                (requested, PASS, SHA, 8), (self.review_view(state="MERGED"), [], SHA, 6),
                (self.review_view(state="CLOSED"), [], SHA, 7)):
            with self.subTest(view=view, checks=checks, expected=expected):
                code, _ = self.run_with({"pr view": [view], "pr checks": [{"out": checks}]},
                                        "--check-approved", expected)
                self.assertEqual(code, want)
                self.assertEqual(sum(c.startswith("pr view") for c in self.calls()), 1)

    def test_승인_대상_커밋이_없으면_기다린다(self):
        for commit in (None, {}, {"oid": None}):
            review = dict(self.review("me", "APPROVED"), commit=commit)
            self.assertIsNone(ci_wait.review_verdict(self.review_view(reviews=[review])["out"]))

    def test_승인_대기_중_기준_브랜치만_바뀌어도_머지하지_않는다(self):
        changed = self.review_view(reviews=[self.review("me", "APPROVED")])
        changed["out"]["baseRefName"] = "main"
        code, _ = self.run_with({"pr view": self.until_green(changed), "run list": [{"out": RUN}],
                                 "pr checks": [{"out": PASS}]}, "--until-approved")
        self.assertEqual(code, 9)

    def test_승인_대기_중_새_head에_승인해도_이전_CI로_통과하지_않는다(self):
        new = "b" * 40
        changed = self.review_view(reviews=[self.review("me", "APPROVED", oid=new)])
        changed["out"]["headRefOid"] = new
        code, _ = self.run_with({"pr view": self.until_green(changed), "run list": [{"out": RUN}],
                                 "pr checks": [{"out": PASS}]}, "--until-approved")
        self.assertEqual(code, 9)

    def test_승인_대기_중_같은_head의_CI가_실패하면_머지하지_않는다(self):
        approved = self.review_view(reviews=[self.review("me", "APPROVED")])
        code, _ = self.run_with({"pr view": self.until_green(approved, {"out": OPEN}),
                                 "run list": [{"out": RUN}], "run view": [{"out": JOBS}],
                                 "pr checks": [{"out": PASS}, {"out": FAIL}],
                                 "api --allow-escape-sequences": [{"out": LOG}]}, "--until-approved")
        self.assertEqual(code, 1)

    def test_until_approved_는_예전_head_의_approve_로_끝나지_않는다(self):
        self.assertIsNone(ci_wait.review_verdict(self.review_view(reviews=[self.review("me", "APPROVED", oid="b" * 40)])["out"]))

    def test_until_approved_는_나중_변경_요청이_앞선_approve_를_덮으면_8(self):
        reviews = [self.review("me", "APPROVED"), self.review("me", "CHANGES_REQUESTED", at="2026-12-03T02:00:00Z")]
        self.assertEqual(ci_wait.review_verdict(self.review_view(reviews=reviews)["out"]), 8)

    def test_until_approved_는_코멘트만으로는_끝나지_않는다(self):
        self.assertIsNone(ci_wait.review_verdict(self.review_view(reviews=[self.review("me", "COMMENTED")])["out"]))

    def test_until_approved_는_이미_머지됐으면_CI_를_보지_않고_6(self):
        code, _ = self.run_with({"pr view": [self.review_view(state="MERGED")]}, "--until-approved")
        self.assertEqual(code, 6)
        self.assertFalse(any(c.startswith("run ") for c in self.calls()))

    def test_until_approved_는_닫혔으면_7(self):
        code, _ = self.run_with({"pr view": [self.review_view(state="CLOSED")]}, "--until-approved")
        self.assertEqual(code, 7)

    def test_until_approved_는_CI_가_실패하면_그_코드를_낸다(self):
        code, _ = self.run_with({"pr view": [self.review_view(), {"out": OPEN}], "run list": [{"out": RUN}],
                                 "pr checks": [{"out": FAIL}], "run view": [{"out": JOBS}],
                                 "api --allow-escape-sequences": [{"out": LOG}]}, "--until-approved")
        self.assertEqual(code, 1)


if __name__ == "__main__":
    unittest.main()
