import json
import os
import signal
import subprocess
import sys
import threading
import time

if not __package__:
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from launcher import host

FRESH = 10
HANDOFF = 600
GRACE = 10
KEPT = ("error", "ask", "options", "choose", "need", "missing", "nextCall")


def read(record):
    try:
        with open(record, encoding="utf-8") as f:
            text = f.read()
    except OSError:
        return None
    try:
        d = json.loads(text)
    except ValueError:
        d = {}
    return d if isinstance(d, dict) else {}


def drop(record):
    try:
        os.unlink(record)
    except OSError:
        pass


def current(record):
    d = read(record)
    if d is None:
        return None
    pid = d.get("pid")
    if isinstance(pid, int) and pid > 0:
        if host.runner_state(pid, d.get("processStarted")) != "gone":
            return d
    else:
        try:
            if time.time() - os.path.getmtime(record) < FRESH:
                return d
        except OSError:
            return None
    drop(record)
    return None


def body(d):
    started = d.get("started") or time.time()
    return {"command": d.get("command"), "elapsedSeconds": max(0, int(time.time() - started)), "log": d.get("log")}


def show_call(file, name="", project=""):
    if name:
        return {"tool": "show", "arguments": {"target": name, "project": project}}
    return {"tool": "show", "arguments": {"target": file}} if file else None


def answer(outcome, d, ok, following):
    command = d.get("command") or "preparation"
    r = {"ok": ok, "outcome": outcome, "preparing": [body(d)]}
    if outcome == "Preparing":
        r["error"] = "%s is already running in the background — wait for it with show, or stop it with stop" % command
    if following:
        r["nextCall"] = following
    return r


def refuse(record, following):
    d = current(record)
    return None if d is None else (answer("Preparing", d, False, following), 1)


def start(record, log, runs, command, root, file, argv, home, following):
    os.makedirs(os.path.dirname(record), exist_ok=True)
    argv = [sys.executable, os.path.abspath(__file__), "run", record, log, runs, command, "--", *argv]
    d = {"command": command, "started": time.time(), "log": log, "root": root, "file": file, "home": home}
    for _ in range(host.BACKGROUND_START_ATTEMPTS):
        existing = current(record)
        if existing is not None:
            return answer("Preparing", existing, False, following), 1
        try:
            if host.processes.start_background(record, argv, d):
                return answer("Started", d, True, following), 0
        except OSError as error:
            return {"ok": False, "error": "Couldn't start %s in the background: %s" % (command, error)}, 1
    return answer("Preparing", read(record) or {"command": command}, False, following), 1


def last_json(text):
    for line in reversed(text.strip().splitlines()):
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if isinstance(d, dict):
            return d
    return {}


def append(runs, line):
    try:
        os.makedirs(os.path.dirname(runs), exist_ok=True)
        with open(runs, "a", encoding="utf-8") as f:
            f.write(json.dumps(line, ensure_ascii=False) + "\n")
    except OSError:
        pass


def limit():
    try:
        return float(os.environ.get("PREVUE_BACKGROUND_LIMIT") or 1800)
    except ValueError:
        return 1800.0


def _stop_requested(marker):
    if marker and os.path.exists(marker):
        drop(marker)
        return True
    return False


def _work(argv, why, stop_file, t0):
    cap = limit()
    child = host.start_owned(argv, stdout=subprocess.PIPE, stderr=sys.stdout)
    chunks = []
    reader = threading.Thread(target=lambda: chunks.append(child.stdout.read().decode("utf-8", "replace")), daemon=True)
    reader.start()
    while child.poll() is None:
        if _stop_requested(stop_file) and not why:
            why.append("Stopped")
        if not why and time.time() - t0 > cap:
            why.append("TimedOut")
            host.timeout_background()
        if why and host.stop_worker(child):
            break
        time.sleep(0.2)
    reader.join(5)
    host.release_owned(child)
    text = "".join(chunks)
    sys.stdout.write(text)
    sys.stdout.flush()
    return last_json(text), child.returncode


def run(record, log, runs, command, argv):
    why = []
    signal.signal(signal.SIGTERM, lambda *_: why.append("Stopped"))
    signal.signal(signal.SIGINT, lambda *_: why.append("Stopped"))
    t0 = time.time()
    stop_file = host.worker_stop_file(record)
    if _stop_requested(stop_file):
        why.append("Stopped")
        result, rc = {}, 1
    else:
        result, rc = _work(argv, why, stop_file, t0)
    outcome = why[0] if why else result.get("outcome") or ("Done" if rc == 0 else "Failed")
    d = read(record) or {}
    line = {"at": time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(t0)), "background": True, "command": command,
            "outcome": outcome, "ok": outcome == "Done", "exitCode": rc, "ms": int((time.time() - t0) * 1000), "log": log}
    if d.get("file"):
        line["file"] = d["file"]
    if outcome != "Done":
        line["result"] = {k: result[k] for k in KEPT if k in result}
    elif isinstance(result.get("nextCall"), dict) and result["nextCall"].get("tool") == "start":
        line["start"] = result["nextCall"].get("arguments") or {}
    append(runs, line)
    if os.path.exists(record) and d.get("pid") in (os.getpid(), None):
        drop(record)
    return 0


def last_line(runs, file=""):
    try:
        with open(runs, encoding="utf-8") as f:
            d = json.loads(f.read().strip().splitlines()[-1])
    except (OSError, ValueError, IndexError):
        return None
    if not isinstance(d, dict) or not d.get("background") or d.get("file", file) != file:
        return None
    return d


def last_run(runs, file=""):
    d = last_line(runs, file)
    if d is None or d.get("outcome") == "Done":
        return None
    r = {k: d[k] for k in ("command", "outcome", "at", "log") if k in d}
    r.update({k: v for k, v in (d.get("result") or {}).items() if k in KEPT})
    return r


def handoff(runs, file):
    d = last_line(runs, file)
    args = d.get("start") if d and file and d.get("file") == file and d.get("outcome") == "Done" else None
    try:
        recent = time.time() - os.path.getmtime(runs) <= HANDOFF
    except OSError:
        recent = False
    if not isinstance(args, dict) or not recent or not os.path.isfile(args.get("classpath") or ""):
        return None
    if args.get("resourcesFrom") and not os.path.isfile(args["resourcesFrom"]):
        return None
    return {k: args[k] for k in ("classpath", "resourcesFrom") if args.get(k)}


def preparing(records):
    return [body(d) for d in (current(r) for r in records if r) if d is not None]


def started_in(d, home, shared):
    return os.path.realpath(d.get("home") or shared) == os.path.realpath(home)


def stop(records, root="", home="", shared=""):
    stopped, unconfirmed, pending = [], [], []
    for record in records:
        d = current(record)
        if d is None or (root and d.get("root") != root) or (home and not started_in(d, home, shared)):
            continue
        item = {k: d[k] for k in ("command", "file") if d.get(k)}
        pid, started = d.get("pid"), d.get("processStarted")
        state, marker = host.request_background_stop(record, pid, started)
        if state == "unknown":
            unconfirmed.append(item)
            continue
        if not marker:
            stopped.append(item)
        if state == "running":
            pending.append((record, pid, started, item, marker))
    deadline = time.monotonic() + GRACE
    while pending:
        remaining = []
        for record, pid, started, item, marker in pending:
            if host.runner_state(pid, started) != "gone":
                remaining.append((record, pid, started, item, marker))
            elif marker:
                drop(marker)
                stopped.append(item)
        pending = remaining
        if not pending or time.monotonic() >= deadline:
            break
        time.sleep(0.2)
    for record, pid, _, item, marker in pending:
        if marker:
            unconfirmed.append(item)
            continue
        host.processes.kill_background(pid)
        drop(record)
    return stopped, unconfirmed


def wait(seconds, records):
    deadline = time.time() + seconds
    while preparing(records):
        if time.time() >= deadline:
            return 1
        time.sleep(0.5)
    return 0


if __name__ == "__main__":
    with host.background_output(sys.argv[3]):
        sys.exit(run(*sys.argv[2:6], sys.argv[7:]))
