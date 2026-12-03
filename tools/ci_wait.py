#!/usr/bin/env python3
"""작업 PR 의 필수 CI(CI 의 CI result)를 한 번에 기다려 판정한다 — implement 의 PR 올리기 도구가 부른다.

    python3 tools/ci_wait.py <PR 번호> [--appear-timeout 600] [--poll 15]
    python3 tools/ci_wait.py <PR 번호> --until-approved     초록 뒤에도 머지 · approve 까지 기다린다(implement 의 승인)

종료 코드: 0 초록 · 1 CI 실패(실패 job 과 로그 요지를 찍는다) · 2 develop 과 충돌(CI 가 뜨지 않는다)
          · 3 상한 안에 run 이 생기지 않았다 · 4 도구 오류(gh 실패 · PR 이 열려 있지 않다 · API 한도가 풀리지 않는다)
          --until-approved 이면 0 대신: 5 head 에 approve 가 있다 · 6 머지됐다 · 7 닫혔다 · 8 변경 요청이 있다

왜 스크립트인가: `gh pr checks --required --watch` 는 CI result 가 생기기 전이면 "no required checks reported"로
곧바로 끝나고, 충돌한 PR 은 pull_request CI 가 아예 뜨지 않는다. 그래서 충돌 확인 → head 의 run 찾기 → run 이
끝날 때까지 watch → 필수 체크 판정 → 실패 로그 요지를 여기서 묶는다. 로그는 jobs 로그 API 로 원인 job 만 받아 첫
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

WORKFLOW = "ci.yml"
REQUIRED = "CI result"
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
STAMP = re.compile(r"^\d{4}-\d\d-\d\dT[\d:.]+Z ")
LOG_LINES = 40
RATE_LIMIT = re.compile(r"API rate limit exceeded|secondary rate limit", re.IGNORECASE)
RATE_LIMIT_RETRIES = 3
SECONDARY_WAIT = 60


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
    # mergeable 은 민 직후 UNKNOWN 이다 — GitHub 가 계산을 마칠 때까지 몇 번 다시 묻는다
    for _ in range(10):
        st = gh_json("pr", "view", str(pr), "--json", "state,mergeable,headRefOid")
        if st["state"] != "OPEN":
            raise GhError(f"PR #{pr} 이 열려 있지 않다({st['state']})")
        if st["mergeable"] == "CONFLICTING":
            raise Conflict
        if st["mergeable"] != "UNKNOWN":
            return st
        time.sleep(poll)
    return st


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
    causes = [j for j in jobs if (first_trouble(j) or {}).get("conclusion") == "failure"]
    if not causes:
        failed = [j for j in view["jobs"] if j.get("conclusion") == "failure"]
        causes = [j for j in failed if j["name"] != REQUIRED] or failed
    victims = [j["name"] for j in jobs if j.get("conclusion") in ("cancelled", "failure") and j not in causes]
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


def wait(pr, timeout, poll):
    while True:
        sha = pr_state(pr, poll)["headRefOid"]
        run = find_run(pr, sha, timeout, poll)
        if run is None:
            print(f"run 없음 — {timeout}초 안에 head {sha[:8]} 의 {WORKFLOW} run 이 생기지 않았다.")
            return 3
        print(f"기다림 — head {sha[:8]} · run {run}", flush=True)
        # 진행 화면은 버린다. 비 TTY 에서는 새로 고칠 때마다 다시 찍혀 기록만 길어진다. 판정은 아래 checks 가 한다
        gh("run", "watch", str(run), "--compact", "--exit-status", "--interval", str(max(3, round(poll))), check=False)
        if gh_json("pr", "view", str(pr), "--json", "headRefOid")["headRefOid"] != sha:
            print("head 가 바뀌었다 — 새 head 의 run 을 다시 기다린다.", flush=True)
            continue
        # 판정은 이름으로 찾는다 — --required 는 ruleset 이 그 이름을 필수로 등록하기 전이면 빈 출력이다.
        # 실패 · 대기 중이면 종료 코드가 0 이 아니어도 JSON 은 찍힌다
        out = gh("pr", "checks", str(pr), "--json", "name,bucket,link", check=False).stdout
        checks = json.loads(out) if out.strip() else []
        verdict = next((c for c in checks if c["name"] == REQUIRED), None)
        bucket = verdict["bucket"] if verdict else None
        if bucket == "pass":
            print(f"초록 — {REQUIRED} 통과 · run {run} · {verdict['link']}")
            return 0
        if bucket in (None, "pending"):
            # watch 가 run 이 끝나기 전에 비정상 종료했다 — 도는 CI 를 실패로 보고하지 않는다
            raise GhError(f"run {run} 을 기다렸지만 {REQUIRED} 판정이 아직 없다({bucket or '체크 없음'})")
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
    if any(r["state"] == "APPROVED" and (r.get("commit") or {}).get("oid", head) == head for r in latest.values()):
        return 5
    return None


REVIEW_MESSAGES = {5: "approve — head 에 approve 가 있다. 머지한다.", 6: "머지됨", 7: "닫힘 — 머지되지 않고 닫혔다.",
                   8: "변경 요청 — 리뷰를 읽고 만들기로 돌아간다."}


def pr_review_view(pr):
    return gh_json("pr", "view", str(pr), "--json", "state,headRefOid,reviews")


def until_approved(pr, timeout, poll):
    verdict = review_verdict(pr_review_view(pr))
    if verdict in (6, 7):
        print(REVIEW_MESSAGES[verdict])
        return verdict
    code = wait(pr, timeout, poll)
    if code != 0:
        return code
    print("머지 · approve 를 기다린다", flush=True)
    while True:
        verdict = review_verdict(pr_review_view(pr))
        if verdict is not None:
            print(REVIEW_MESSAGES[verdict])
            return verdict
        time.sleep(poll)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("pr", type=int)
    ap.add_argument("--appear-timeout", type=int, default=600, help="run 이 생기기를 기다리는 상한(초)")
    ap.add_argument("--poll", type=float, default=15, help="다시 묻는 간격(초)")
    ap.add_argument("--until-approved", action="store_true", help="초록 뒤에도 머지 · approve · 닫힘 · 변경 요청까지 기다린다")
    a = ap.parse_args(argv)
    try:
        if a.until_approved:
            return until_approved(a.pr, a.appear_timeout, a.poll)
        return wait(a.pr, a.appear_timeout, a.poll)
    except Conflict:
        return conflict(a.pr)
    except (GhError, OSError, json.JSONDecodeError, KeyError) as e:
        print(f"도구 오류 — {e}", file=sys.stderr)
        return 4


if __name__ == "__main__":
    sys.exit(main())
