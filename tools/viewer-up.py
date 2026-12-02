#!/usr/bin/env python3
"""뷰어 검사용 fixtures/pearl 데몬을 이 체크아웃으로 띄우고 뷰어 URL 한 줄을 stdout 에 낸다.

이미 준비된 단계는 건너뛰어, 다시 부르면 warmup 없이 같은 URL 을 준다.
픽스처 소스가 데몬보다 새로우면(브랜치 병합) 그 데몬만 내리고 다시 띄운다 — viewer-check 가 그 데몬을 쥐고 있으면 멈춘다. 진행과 다음에 칠 명령은 stderr 로 낸다.
종료 0 URL 을 냈다 · 1 준비하지 못했다(그 응답을 stderr 에 싣는다).
툴체인이 없으면 내려받지 않고 멈춘다 — prevue setup 은 내려받기라 사람의 승인이 든다.
"""
import json
import os
import shlex
import subprocess
import sys
from urllib.parse import urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PREVUE = os.path.join(ROOT, "plugin/bin/prevue")
FIXTURE = os.path.join(ROOT, "fixtures/pearl")
BOARD = os.path.join(FIXTURE, "feature/pearl/src/main/kotlin/com/example/pearl/feature/pearl/AdaptivePreviews.kt")
LOCKS = os.path.join(ROOT, ".cache/viewer-check")


def say(line):
    print("viewer-up: " + line, file=sys.stderr, flush=True)


def fail(line, answer=""):
    say(line)
    if answer:
        print(answer, file=sys.stderr)
    sys.exit(1)


def prevue(*args):
    run = subprocess.run([PREVUE, *args], cwd=ROOT, stdout=subprocess.PIPE, text=True)
    out = run.stdout.strip()
    try:
        answer = json.loads(out.splitlines()[-1]) if out else {}
    except ValueError:
        answer = {}
    return run.returncode, answer, out


def doctor():
    _, answer, out = prevue("doctor", BOARD)
    if not isinstance(answer.get("missing"), list):
        fail("doctor 응답을 읽지 못했다", out)
    return answer, out


def own_start(next_command):
    # PATH 의 prevue 나 다른 체크아웃의 prevue 로 띄우면 그 체크아웃의 데몬 · 코드로 그린다
    argv = shlex.split(next_command)
    if not argv or os.path.basename(argv[0]) != "prevue" or argv[1:2] != ["start"]:
        fail("doctor 의 next 가 start 가 아니다: " + next_command)
    return argv[1:] + ["--no-watch", "--no-open"]


def newest_source(fixture):
    newest = 0.0
    for top, dirs, files in os.walk(fixture):
        dirs[:] = [d for d in dirs if d != "build" and not d.startswith(".")]
        if "src" not in os.path.relpath(top, fixture).split(os.sep):
            continue
        for name in files:
            newest = max(newest, os.stat(os.path.join(top, name)).st_mtime)
    return newest


def daemon_started(port, home=None):
    home = home or os.environ.get("PREVUE_HOME") or os.path.expanduser("~/.prevue")
    try:
        return os.stat(os.path.join(home, "daemons", f"daemon-{port}.pid")).st_mtime
    except FileNotFoundError:
        return None


def lock_holder(port, locks=LOCKS):
    try:
        with open(os.path.join(locks, f"daemon-{port}.lock")) as f:
            pid = int(f.read().strip())
    except (FileNotFoundError, ValueError):
        return None
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return None
    except PermissionError:
        pass
    return pid


def is_stale(port, fixture=FIXTURE, home=None):
    started = daemon_started(port, home)
    return started is not None and newest_source(fixture) > started


def main():
    rc, _, out = prevue("setup", "--offline")
    if rc != 0:
        fail("setup --offline 이 실패했다 — 받아 둔 툴체인이 없으면 사람이 prevue setup 을 승인해야 한다", out)

    answer, out = doctor()
    if "dump" in answer["missing"]:
        say("덤프가 없다 — warmup --resources-from :app (Gradle 한 번)")
        rc, _, wout = prevue("warmup", BOARD, "--resources-from", ":app")
        if rc != 0:
            fail("warmup 이 실패했다", wout)
        answer, out = doctor()
    if not answer["missing"] and answer.get("viewer"):
        port = urlparse(answer["viewer"]).port
        if is_stale(port):
            holder = lock_holder(port)
            if holder:
                fail(f"픽스처 소스가 데몬({port})보다 새롭지만 viewer-check(pid {holder})가 그 데몬을 쓰고 있어 다시 띄우지 않는다 — 끝난 뒤 다시 부른다")
            say(f"픽스처 소스가 데몬({port})보다 새롭다 — 내리고 다시 띄운다")
            rc, _, tout = prevue("stop", BOARD)
            if rc != 0:
                fail("stop 이 실패했다", tout)
            answer, out = doctor()
    if answer["missing"] == ["daemon"]:
        say("데몬이 없다 — start --no-watch --no-open")
        rc, _, sout = prevue(*own_start(answer.get("next", "")))
        if rc != 0:
            fail("start 가 실패했다", sout)
        answer, out = doctor()
    if answer["missing"] or not answer.get("viewer"):
        fail("준비가 끝나지 않았다", out)

    viewer = answer["viewer"]
    say("준비됨. 다음 명령:")
    for line in (
        f"node tools/viewer-check.mjs {viewer} --ref origin/develop",
        f"node tests/viewer/baseline.mjs {viewer} --check tests/viewer/baseline.json",
        f"node tests/viewer/restart.mjs {viewer} {os.path.relpath(BOARD, ROOT)} --resources-from :app",
    ):
        print("  " + line, file=sys.stderr)
    print(viewer)


if __name__ == "__main__":
    main()
