import json
import os
import signal
import subprocess
import sys
import tempfile
import threading
import time
from contextlib import redirect_stderr, redirect_stdout

if not __package__:
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from launcher.owned_process import release_owned, service_options, start_owned
from launcher.server_records import signal0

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


def runner_state(pid, started):
    if signal0(pid) == "esrch":
        return "gone"
    if os.name == "nt":
        from launcher.windows_process import start_time

        observed = start_time(pid)
        if observed is None or not isinstance(started, int):
            return "unknown"
        if observed != started:
            return "gone"
    return "running"


def stop_marker(record, pid, started):
    return f"{record}.{pid}.{started}.stop"


def current(record):
    d = read(record)
    if d is None:
        return None
    pid = d.get("pid")
    if isinstance(pid, int) and pid > 0:
        if runner_state(pid, d.get("processStarted")) != "gone":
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


def show_call(file):
    return {"tool": "show", "arguments": {"target": file}} if file else None


def answer(outcome, d, file, ok):
    command = d.get("command") or "preparation"
    r = {"ok": ok, "outcome": outcome, "preparing": [body(d)]}
    if outcome == "Preparing":
        r["error"] = "%s is already running in the background — wait for it with show, or stop it with stop" % command
    nxt = show_call(file)
    if nxt:
        r["nextCall"] = nxt
    return r


def refuse(record, file):
    d = current(record)
    return None if d is None else (answer("Preparing", d, file, False), 1)


def _start_windows(record, argv, d):
    from launcher.windows_process import start_time

    file = d["file"]
    existing = current(record)
    if existing is not None:
        return answer("Preparing", existing, file, False), 1

    temporary = None
    runner = None
    published = False
    try:
        runner = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                                  stderr=subprocess.DEVNULL, **service_options())
        started = start_time(runner.pid)
        if started is None:
            raise OSError("Couldn't identify the background preparation process")
        d.update(pid=runner.pid, processStarted=started)
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=os.path.dirname(record), delete=False) as f:
            temporary = f.name
            json.dump(d, f, ensure_ascii=False)
        try:
            os.rename(temporary, record)
        except FileExistsError:
            return answer("Preparing", read(record) or {"command": d["command"]}, file, False), 1
        published = True
        os.write(runner.stdin.fileno(), b"1")
    except OSError as error:
        if published:
            drop(record)
        return {"ok": False, "error": "Couldn't start %s in the background: %s" % (d["command"], error)}, 1
    finally:
        if runner is not None:
            runner.stdin.close()
        if temporary is not None and not published:
            drop(temporary)
    return answer("Started", d, file, True), 0


def start(record, log, runs, command, root, file, argv, home):
    os.makedirs(os.path.dirname(record), exist_ok=True)
    argv = [sys.executable, os.path.abspath(__file__), "run", record, log, runs, command, "--", *argv]
    d = {"command": command, "started": time.time(), "log": log, "root": root, "file": file, "home": home}
    if os.name == "nt":
        return _start_windows(record, argv, d)
    for _ in range(2):
        existing = current(record)
        if existing is not None:
            return answer("Preparing", existing, file, False), 1
        try:
            fd = os.open(record, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
            break
        except FileExistsError:
            continue
    else:
        return answer("Preparing", read(record) or {"command": command}, file, False), 1
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f, open(log, "w") as out:
            runner = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=out,
                                      stderr=subprocess.STDOUT, **service_options())
            d["pid"] = runner.pid
            json.dump(d, f, ensure_ascii=False)
    except OSError as error:
        drop(record)
        return {"ok": False, "error": "Couldn't start %s in the background: %s" % (command, error)}, 1
    return answer("Started", d, file, True), 0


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
    child = start_owned(argv, stdout=subprocess.PIPE, stderr=sys.stdout)
    chunks = []
    reader = threading.Thread(target=lambda: chunks.append(child.stdout.read().decode("utf-8", "replace")), daemon=True)
    reader.start()
    while child.poll() is None:
        if _stop_requested(stop_file) and not why:
            why.append("Stopped")
        if not why and time.time() - t0 > cap:
            why.append("TimedOut")
            if os.name != "nt":
                try:
                    os.killpg(os.getpgrp(), signal.SIGTERM)
                except OSError:
                    pass
        if os.name == "nt" and why:
            child.terminate()
            child.wait()
            break
        time.sleep(0.2)
    reader.join(5)
    release_owned(child)
    text = "".join(chunks)
    sys.stdout.write(text)
    sys.stdout.flush()
    return last_json(text), child.returncode


def run(record, log, runs, command, argv):
    why = []
    signal.signal(signal.SIGTERM, lambda *_: why.append("Stopped"))
    signal.signal(signal.SIGINT, lambda *_: why.append("Stopped"))
    t0 = time.time()
    stop_file = None
    if os.name == "nt":
        from launcher.windows_process import start_time

        stop_file = stop_marker(record, os.getpid(), start_time(os.getpid()))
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
        if os.name == "nt":
            state = runner_state(pid, started) if isinstance(pid, int) and pid > 0 else "unknown"
            if state == "gone":
                stopped.append(item)
            elif state == "unknown":
                unconfirmed.append(item)
            else:
                marker = stop_marker(record, pid, started)
                try:
                    with open(marker, "w"):
                        pass
                except OSError:
                    unconfirmed.append(item)
                else:
                    pending.append((record, pid, started, item, marker))
        else:
            if isinstance(pid, int) and pid > 0:
                try:
                    os.killpg(pid, signal.SIGTERM)
                except OSError:
                    pass
                pending.append((record, pid, None, item, None))
            stopped.append(item)
    deadline = time.monotonic() + GRACE
    while pending:
        remaining = []
        for record, pid, started, item, marker in pending:
            if runner_state(pid, started) != "gone":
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
        try:
            os.killpg(pid, signal.SIGKILL)
        except OSError:
            pass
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
    if os.name == "nt":
        if sys.stdin.buffer.read(1) != b"1":
            sys.exit(1)
        with open(sys.argv[3], "w") as log, redirect_stdout(log), redirect_stderr(log):
            sys.exit(run(*sys.argv[2:6], sys.argv[7:]))
    sys.exit(run(*sys.argv[2:6], sys.argv[7:]))
