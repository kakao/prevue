#!/usr/bin/env python3
"""작업 PR 의 필수 CI(CI 의 CI result)를 한 번에 기다려 판정한다 — submit 스킬이 부른다.

    python3 tools/ci_wait.py <PR 번호> [--appear-timeout 600] [--poll 15]
    python3 tools/ci_wait.py <PR 번호> --until-approved     초록 뒤에도 머지 · approve 까지 기다린다(사용자 PR 검토)
    python3 tools/ci_wait.py <PR 번호> --check-approved <전체 SHA>     머지 직전 한 번만 확인한다

종료 코드: 0 초록 · 1 CI 실패(실패 job 과 로그 요지를 찍는다) · 2 develop 과 충돌(CI 가 뜨지 않는다)
          · 3 상한 안에 run 이 생기지 않았다 · 4 도구 오류(gh 실패 · PR 이 열려 있지 않다 · API 한도가 풀리지 않는다)
          · 9 PR head 가 브랜치 head(또는 그 브랜치를 체크아웃한 로컬 HEAD)와 끝내 다르거나 승인 대기 대상이 바뀌었다
          --until-approved 이면 0 대신: 5 head 에 approve 가 있다 · 6 머지됐다 · 7 닫혔다 · 8 변경 요청이 있다
          --check-approved 도 5~9를 쓰며 10은 승인이나 필수 CI를 다시 확인해야 한다

왜 스크립트인가: `gh pr checks --required --watch` 는 CI result 가 생기기 전이면 "no required checks reported"로
곧바로 끝나고, 충돌한 PR 은 pull_request CI 가 아예 뜨지 않는다. 그래서 head 의 run 찾기 → run 이 끝날 때까지
폴링 → 필수 체크 판정 → 실패 로그 요지를 여기서 묶고, 기다리는 내내(run 대기 · approve 대기 포함) 충돌을 본다. 로그는 jobs 로그 API 로 원인 job 만 받아 첫
##[error] 앞부분을 자른다 — `--log-failed` 는 실패 job 전부(실패를 옮기기만 하는 CI result 포함)를 한 덩어리로
쏟아 원인 job 이 섞인다. 실패한 job 은 run 을 취소하므로 결론이 cancelled 여도 처음 막힌 스텝이 failure 인 job 을
원인으로 본다. GitHub API 한도(403)는 재설정 시각까지 기다렸다 같은 호출을 다시 한다. 일시 실패인지 · 다시 돌릴지는 부른 쪽이 판단한다 — 여기서 재실행하지 않는다.
"""

import argparse
import json
import re
import subprocess
import sys
import time
from urllib.parse import quote

WORKFLOW = "ci.yml"
REQUIRED = "CI result"
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
STAMP = re.compile(r"^\d{4}-\d\d-\d\dT[\d:.]+Z ")
LOG_LINES = 40
RATE_LIMIT = re.compile(r"API rate limit exceeded|secondary rate limit", re.IGNORECASE)
RATE_LIMIT_RETRIES = 3
SECONDARY_WAIT = 60
UNKNOWN_READS = 10
CONFLICT_READS = 4
HEAD_READS = 8


class GhError(Exception):
    pass


class Conflict(Exception):
    pass


def run_gh(args):
    return subprocess.run(["gh", *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)


def wait_rate_limit():
    p = run_gh(["api", "rate_limit"])
    try:
        resources = json.loads(p.stdout)["resources"] if p.returncode == 0 else {}
    except (json.JSONDecodeError, KeyError, TypeError):
        resources = {}
    spent = {k: r["reset"] for k, r in resources.items() if k in ("core", "graphql") and r.get("remaining") == 0}
    if not spent:
        print(f"API 한도 — 2차 한도로 보인다. {SECONDARY_WAIT}초 기다린다.", flush=True)
        time.sleep(SECONDARY_WAIT)
        return
    reset = max(spent.values())
    delay = max(0, reset - time.time())
    print(f"API 한도 — {', '.join(sorted(spent))} 재설정 {time.strftime('%H:%M:%S', time.localtime(reset))}"
          f"({int(delay)}초 뒤)까지 기다린다.", flush=True)
    time.sleep(delay + 5 if delay else 0)


class HeadMismatch(Exception):
    pass


def gh(*args, check=True):
    for attempt in range(RATE_LIMIT_RETRIES + 1):
        p = run_gh(args)
        if p.returncode == 0 or not RATE_LIMIT.search(p.stderr):
            break
        if attempt == RATE_LIMIT_RETRIES:
            raise GhError(f"API 한도 — gh {' '.join(args)} 가 {RATE_LIMIT_RETRIES}번 기다린 뒤에도 막혔다: {p.stderr.strip()}")
        wait_rate_limit()
    if check and p.returncode != 0:
        raise GhError(f"gh {' '.join(args)} — 종료 {p.returncode}: {p.stderr.strip()}")
    return p


def gh_json(*args):
    return json.loads(gh(*args).stdout or "null")


def pr_state(pr, poll):
    conflicts = unknowns = 0
    while True:
        st = gh_json("pr", "view", str(pr), "--json", "state,mergeable,headRefOid,headRefName")
        if st["state"] != "OPEN":
            raise GhError(f"PR #{pr} 이 열려 있지 않다({st['state']})")
        if st["mergeable"] == "CONFLICTING":
            conflicts += 1
            if conflicts >= CONFLICT_READS:
                raise Conflict
        elif st["mergeable"] == "UNKNOWN":
            conflicts = 0
            unknowns += 1
            if unknowns >= UNKNOWN_READS:
                return st
        else:
            return st
        time.sleep(poll)


def git(*args):
    try:
        p = subprocess.run(["git", *args], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    except OSError:
        return None
    return p.stdout.strip() if p.returncode == 0 else None


def branch_heads(st):
    name = st["headRefName"]
    remote = gh("api", "--jq", ".object.sha", f"repos/{{owner}}/{{repo}}/git/ref/heads/{quote(name, safe='/')}").stdout
    heads = {"브랜치": remote.strip()}
    if git("symbolic-ref", "--short", "-q", "HEAD") == name:
        local = git("rev-parse", "HEAD")
        if local:
            heads["로컬"] = local
    return heads


def settled_head(pr, poll):
    for i in range(HEAD_READS):
        st = pr_state(pr, poll)
        heads = branch_heads(st)
        if all(h == st["headRefOid"] for h in heads.values()):
            return st["headRefOid"]
        if i < HEAD_READS - 1:
            time.sleep(poll)
    shas = " · ".join(f"{k} {v[:8]}" for k, v in heads.items())
    if heads["브랜치"] != st["headRefOid"]:
        why = "브랜치는 올라갔는데 PR head 가 따라오지 않았다 — 빈 커밋을 밀어 PR head 를 맞추고 다시 기다린다."
    else:
        why = "로컬 HEAD 가 브랜치와 다르다 — 아직 밀지 않았으면 밀고 다시 기다린다."
    raise HeadMismatch(f"헤드 불일치 — PR #{pr} head {st['headRefOid'][:8]} · {shas}. {why}")


def conflict(pr):
    print(f"충돌 — PR #{pr} 이 develop 과 충돌(mergeable=CONFLICTING)해 pull_request CI 가 뜨지 않는다. "
          "origin/develop 을 merge 해 풀고 다시 민다.")
    return 2


def find_run(pr, sha, timeout, poll):
    deadline = time.monotonic() + timeout
    while True:
        runs = gh_json("run", "list", "--commit", sha, "--event", "pull_request", "--workflow", WORKFLOW,
                       "--limit", "1", "--json", "databaseId")
        if runs:
            return runs[0]["databaseId"]
        pr_state(pr, poll)
        if time.monotonic() >= deadline:
            return None
        time.sleep(poll)


def failure_excerpt(log):
    lines = [STAMP.sub("", ANSI.sub("", ln)) for ln in log.splitlines()]
    end = next((i for i, ln in enumerate(lines) if ln.startswith("##[error]")), len(lines) - 1)
    return lines[max(0, end - LOG_LINES + 1):end + 1]


def first_trouble(job):
    return next((st for st in job.get("steps") or [] if st.get("conclusion") not in ("success", "skipped", "", None)), None)


def report_failure(run):
    view = gh_json("run", "view", str(run), "--json", "attempt,url,jobs")
    print(f"CI 실패 — run {run} attempt {view['attempt']} · {view['url']}")
    jobs = [j for j in view["jobs"] if j["name"] != REQUIRED]
    causes = [j for j in jobs if j.get("conclusion") == "failure" or (first_trouble(j) or {}).get("conclusion") == "failure"]
    causes = causes or [j for j in view["jobs"] if j.get("conclusion") == "failure"]
    victims = [j["name"] for j in jobs if j.get("conclusion") == "cancelled" and j not in causes]
    for job in causes:
        steps = [s["name"] for s in job.get("steps", []) if s.get("conclusion") == "failure"]
        print(f"\n## {job['name']} — 실패 스텝: {', '.join(steps) or '(모름)'}")
        # 원인 job 의 로그만 받는다 — --log-failed 는 실패 job 전부를 한 덩어리로 쏟는다
        log = gh("api", "--allow-escape-sequences", f"repos/{{owner}}/{{repo}}/actions/jobs/{job['databaseId']}/logs",
                 check=False)
        if log.returncode != 0:
            print(f"(로그를 못 읽었다: {log.stderr.strip()})")
            continue
        print("\n".join(failure_excerpt(log.stdout)))
    if victims:
        print(f"\n취소만 당함: {', '.join(victims)}")
    return 1


def required_check(pr):
    out = gh("pr", "checks", str(pr), "--json", "name,bucket,link", check=False).stdout
    checks = json.loads(out) if out.strip() else []
    return next((c for c in checks if c["name"] == REQUIRED), None)


def watch_run(pr, run, poll):
    while gh_json("run", "view", str(run), "--json", "status")["status"] != "completed":
        pr_state(pr, poll)
        time.sleep(poll)


def await_verdict(pr, sha, run, timeout, poll):
    deadline = time.monotonic() + timeout
    while True:
        if gh_json("pr", "view", str(pr), "--json", "headRefOid")["headRefOid"] != sha:
            return None
        verdict = required_check(pr)
        bucket = verdict["bucket"] if verdict else None
        if bucket not in (None, "pending"):
            return verdict
        if time.monotonic() >= deadline:
            raise GhError(f"run {run} 은 끝났지만 {timeout}초 안에 {REQUIRED} 판정이 아직 없다({bucket or '체크 없음'})")
        time.sleep(poll)


def check_target(expected, actual):
    if expected is not None and actual != expected:
        raise HeadMismatch(f"승인 대상 변경 — {expected} → {actual}. 새 대상의 검증과 PR을 대조한다.")


def wait(pr, timeout, poll, expected_head=None):
    while True:
        sha = settled_head(pr, poll)
        check_target(expected_head, sha)
        run = find_run(pr, sha, timeout, poll)
        if run is None:
            print(f"run 없음 — {timeout}초 안에 head {sha[:8]} 의 {WORKFLOW} run 이 생기지 않았다.")
            return 3
        print(f"기다림 — head {sha[:8]} · run {run}", flush=True)
        watch_run(pr, run, poll)
        verdict = await_verdict(pr, sha, run, timeout, poll)
        if verdict is None or settled_head(pr, poll) != sha:
            print("head 가 바뀌었다 — 새 head 의 run 을 다시 기다린다.", flush=True)
            continue
        if verdict["bucket"] == "pass":
            print(f"초록 — {REQUIRED} 통과 · head {sha[:8]} · run {run} · {verdict['link']}")
            return 0
        return report_failure(run)


def review_verdict(view):
    if view["state"] == "MERGED":
        return 6
    if view["state"] == "CLOSED":
        return 7
    latest = {}
    for r in sorted(view.get("reviews") or [], key=lambda r: r.get("submittedAt") or ""):
        if r["state"] in ("APPROVED", "CHANGES_REQUESTED"):
            latest[(r.get("author") or {}).get("login")] = r
    if any(r["state"] == "CHANGES_REQUESTED" for r in latest.values()):
        return 8
    head = view["headRefOid"]
    if head and any(r["state"] == "APPROVED" and (r.get("commit") or {}).get("oid") == head for r in latest.values()):
        return 5
    return None


REVIEW_MESSAGES = {5: "approve — 현재 head 의 필수 CI와 승인을 확인했다.", 6: "머지됨", 7: "닫힘 — 머지되지 않고 닫혔다.",
                   8: "변경 요청 — 리뷰를 읽고 구현으로 돌아간다."}


def pr_review_view(pr):
    view = gh_json("pr", "view", str(pr), "--json", "state,mergeable,headRefOid,baseRefName,reviews")
    if view["baseRefName"] != "develop":
        raise HeadMismatch(f"승인 대상 변경 — PR #{pr} 기준이 develop이 아니다. 현재 PR을 대조한다.")
    return view


def check_approved(pr, head):
    view = pr_review_view(pr)
    verdict = review_verdict(view)
    if verdict not in (6, 7):
        check_target(head, view["headRefOid"])
        if verdict is None:
            print("현재 승인이 없다. PR 검토로 돌아간다.")
            return 10
        if verdict == 5 and (view["mergeable"] == "CONFLICTING" or (required_check(pr) or {}).get("bucket") != "pass"):
            print("머지 가능 여부와 필수 CI를 다시 확인한다.")
            return 10
    print(REVIEW_MESSAGES[verdict], head)
    return verdict


def until_approved(pr, timeout, poll):
    initial = pr_review_view(pr)
    verdict = review_verdict(initial)
    if verdict in (6, 7):
        print(REVIEW_MESSAGES[verdict])
        return verdict
    head = initial["headRefOid"]
    code = wait(pr, timeout, poll, head)
    if code != 0:
        return code
    print("머지 · approve 를 기다린다", flush=True)
    conflicts = 0
    while True:
        view = pr_review_view(pr)
        verdict = review_verdict(view)
        if verdict in (6, 7):
            print(REVIEW_MESSAGES[verdict])
            return verdict
        check_target(head, view["headRefOid"])
        if verdict == 8:
            print(REVIEW_MESSAGES[verdict])
            return verdict
        if verdict == 5 and view["mergeable"] != "CONFLICTING":
            if (required_check(pr) or {}).get("bucket") == "pass":
                print(REVIEW_MESSAGES[verdict], head)
                return verdict
            code = wait(pr, timeout, poll, head)
            if code:
                return code
            continue
        conflicts = conflicts + 1 if view.get("mergeable") == "CONFLICTING" else 0
        if conflicts >= CONFLICT_READS:
            raise Conflict
        time.sleep(poll)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("pr", type=int)
    ap.add_argument("--appear-timeout", type=int, default=600, help="run 이 생기기를 기다리는 상한(초)")
    ap.add_argument("--poll", type=float, default=15, help="다시 묻는 간격(초)")
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--check-approved", metavar="SHA", help="머지 직전 해당 head의 승인과 필수 CI를 한 번 확인한다")
    mode.add_argument("--until-approved", action="store_true", help="초록 뒤에도 머지 · approve · 닫힘 · 변경 요청까지 기다린다")
    a = ap.parse_args(argv)
    try:
        if a.check_approved is not None:
            return check_approved(a.pr, a.check_approved)
        if a.until_approved:
            return until_approved(a.pr, a.appear_timeout, a.poll)
        return wait(a.pr, a.appear_timeout, a.poll)
    except Conflict:
        return conflict(a.pr)
    except HeadMismatch as e:
        print(e)
        return 9
    except (GhError, OSError, json.JSONDecodeError, KeyError) as e:
        print(f"도구 오류 — {e}", file=sys.stderr)
        return 4


if __name__ == "__main__":
    sys.exit(main())
