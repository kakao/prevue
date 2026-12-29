"""작업 루트에서 진행 기록과 Git을 읽어 다음 작업을 고른다. --status만 원격을 조회한다."""

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

RECORD = Path("agentdocs/implement/progress.md")
SKILLS = ("plan", "coding", "review", "screen", "submit")
STATES = {"pending", "running", "done", "failed", "blocked"}
EXTRA = {"review": {"skipped"}, "screen": {"skipped", "unverified"}}
TARGETS = ("pr_target", "ci_target", "approved_target")
SHA = r"(?:[a-f0-9]{40}|[a-f0-9]{64})"


def initial(branch, head):
    return {"branch": branch, "head": head, "phase": "implement",
            **dict.fromkeys(SKILLS, "pending"), **dict.fromkeys(TARGETS, "none")}


def parse(text):
    lines = text.splitlines()
    if not lines or lines[0] != "---" or "---" not in lines[1:]:
        raise ValueError("진행 기록 머리말의 경계를 확인한다.")
    fields = initial("", "")
    data = {}
    for line in lines[1:lines.index("---", 1)]:
        name, _, value = line.partition(": ")
        if name not in fields or name in data or not value.strip():
            raise ValueError(f"알 수 없거나 중복 또는 빈 필드 — {name}")
        data[name] = value.strip()
    if fields.keys() != data.keys():
        raise ValueError(f"빠진 필드 — {sorted(fields.keys() - data.keys())}")
    if not re.fullmatch(SHA, data["head"]) or data["phase"] not in ("implement", "review", "submit"):
        raise ValueError("head 또는 phase를 확인한다.")
    for skill in SKILLS:
        if data[skill] not in STATES | EXTRA.get(skill, set()):
            raise ValueError(f"{skill}의 상태를 확인한다.")
    for name in TARGETS:
        if data[name] != "none" and not re.fullmatch(r"[1-9][0-9]*@develop@" + SHA, data[name]):
            raise ValueError(f"{name}의 PR 번호·기준·커밋을 확인한다.")
    return data


def decide(data, branch, head, dirty):
    phase = data["phase"]

    def result(action, reason="", *, to=phase, candidates=()):
        return dict(action=action, reason=reason, candidates=list(candidates),
                    current_phase=phase, next_phase=to, ready=to != phase)

    if data["branch"] != branch:
        return result("stop", "다른 브랜치의 진행 기록")
    interrupted = [f"{s}={data[s]}" for s in SKILLS if data[s] in ("running", "failed", "blocked")]
    if interrupted:
        return result("reconcile", ", ".join(interrupted))
    if data["head"] != head or (dirty and data["coding"] == "done"):
        return result("reconcile", "변경과 검증 범위 대조")
    for group in (("plan",), ("coding",), ("review", "screen")):
        pending = [s for s in group if data[s] == "pending"]
        if pending:
            if phase != "implement":
                return result("transition", to="implement")
            return result("run", candidates=pending)

    if phase == "implement":
        return result("transition", to="review")
    if data["submit"] == "pending":
        if phase == "submit":
            return result("transition", to="review")
        return result("run", candidates=["submit pr"])

    target = data["pr_target"]
    if target == "none" or target.split("@")[-1] != head or data["ci_target"] != target:
        return result("reconcile", "PR과 필수 CI의 대상 대조")
    if data["approved_target"] != target:
        if phase == "submit":
            return result("transition", to="review")
        return result("wait", "현재 PR 검토")
    if phase == "review":
        return result("transition", to="submit")
    return result("run", candidates=["submit merge"])


def read(*args):
    return subprocess.check_output(args, text=True).strip()


def status(branch, head):
    fields = "number,url,state,headRefName,baseRefName,headRefOid,isCrossRepository,body,mergeCommit"
    prs = json.loads(read("gh", "pr", "list", "--state", "all", "--head", branch, "--json", fields))
    if not isinstance(prs, list) or len(prs) > 1:
        raise ValueError("PR 조회 결과를 하나로 확정할 수 없다.")
    pr = prs[0] if prs else None
    if prs:
        if pr["headRefName"] != branch or pr["baseRefName"] != "develop" or pr["isCrossRepository"]:
            raise ValueError("PR 저장소·브랜치·기준 불일치")
        if pr["state"] in ("MERGED", "CLOSED"):
            return dict(action="cleanup" if pr["state"] == "MERGED" else "stop", pr=pr)
        if pr["state"] != "OPEN":
            raise ValueError("알 수 없는 PR 상태")
    remote = read("git", "ls-remote", "--heads", "origin", f"refs/heads/{branch}").split()
    remote_head = remote[0] if remote else None
    if remote_head == head:
        action = "create" if not pr else ("compare" if pr["headRefOid"] == head else "reconcile")
    elif not remote_head:
        action = "reconcile" if pr else "push"
    else:
        read("git", "merge-base", "--is-ancestor", remote_head, head)
        action = "push"
    return dict(action=action, remote_head=remote_head, pr=pr)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--template", action="store_true", help="새 기록의 머리말 출력")
    mode.add_argument("--status", action="store_true", help="현재 브랜치의 PR과 원격 커밋 조회")
    args = parser.parse_args()
    if Path.cwd() != Path(read("git", "rev-parse", "--show-toplevel")):
        raise ValueError("워크트리 루트에서 실행한다.")
    branch = read("git", "branch", "--show-current")
    if not branch or branch in ("main", "develop"):
        raise ValueError("작업 브랜치에서 실행한다.")
    head = read("git", "rev-parse", "HEAD")
    if args.template:
        print("---")
        for name, value in initial(branch, head).items():
            print(f"{name}: {value}")
        print("---")
        return
    if args.status:
        answer = status(branch, head)
    else:
        data = parse(RECORD.read_text(encoding="utf-8"))
        answer = decide(data, branch, head, bool(read("git", "status", "--porcelain")))
    print(json.dumps(answer, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
