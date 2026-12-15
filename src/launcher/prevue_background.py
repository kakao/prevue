import json
import os
import signal
import subprocess
import sys
import threading
import time

if __package__:
    from launcher.server_records import signal0
else:
    from server_records import signal0

FRESH = 10
HANDOFF = 600
GRACE = 10
KEPT = ("error", "ask", "options", "choose", "need", "missing", "nextCall", "next")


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
        if signal0(pid) != "esrch":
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


def emit(response, code):
    print(json.dumps(response, ensure_ascii=False))
    return code


def refuse(record, file):
    d = current(record)
    if d is None:
        return 0
    return emit(answer("Preparing", d, file, False), 1)


def start(record, log, runs, command, root, file, argv):
    os.makedirs(os.path.dirname(record), exist_ok=True)
    for _ in range(2):
        d = current(record)
        if d is not None:
            return emit(answer("Preparing", d, file, False), 1)
        try:
            fd = os.open(record, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
            break
        except FileExistsError:
            continue
    else:
        return emit(answer("Preparing", read(record) or {"command": command}, file, False), 1)
    try:
        with open(log, "w") as out:
            runner = subprocess.Popen([sys.executable, os.path.abspath(__file__), "run", record, log, runs, command, "--", *argv],
                                      stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT, start_new_session=True)
    except OSError as error:
        os.close(fd)
        drop(record)
        return emit({"ok": False, "error": "Couldn't start %s in the background: %s" % (command, error)}, 1)
    d = {"command": command, "started": time.time(), "pid": runner.pid, "log": log, "root": root, "file": file}
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False)
    return emit(answer("Started", d, file, True), 0)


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


def run(record, log, runs, command, argv):
    why = []
    cap = limit()
    signal.signal(signal.SIGTERM, lambda *_: why.append("Stopped"))
    signal.signal(signal.SIGINT, lambda *_: why.append("Stopped"))
    t0 = time.time()
    env = dict(os.environ, PREVUE_BACKGROUND_CHILD=record)
    env.pop("PREVUE_ENVELOPED", None)
    child = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=sys.stdout, env=env)
    chunks = []
    reader = threading.Thread(target=lambda: chunks.append(child.stdout.read().decode("utf-8", "replace")), daemon=True)
    reader.start()
    while child.poll() is None:
        if not why and time.time() - t0 > cap:
            why.append("TimedOut")
            try:
                os.killpg(os.getpgrp(), signal.SIGTERM)
            except OSError:
                pass
        time.sleep(0.2)
    reader.join(5)
    text = "".join(chunks)
    sys.stdout.write(text)
    sys.stdout.flush()
    result = last_json(text)
    rc = child.returncode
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
    r.update(d.get("result") or {})
    return r


def handoff(runs, file):
    d = last_line(runs, file)
    args = d.get("start") if d and file and d.get("file") == file and d.get("outcome") == "Done" else None
    try:
        recent = time.time() - os.path.getmtime(runs) <= HANDOFF
    except OSError:
        recent = False
    if not isinstance(args, dict) or not recent or not os.path.isfile(args.get("classpath") or ""):
        return []
    words = ["--classpath", args["classpath"]]
    if args.get("resourcesFrom"):
        if not os.path.isfile(args["resourcesFrom"]):
            return []
        words += ["--resources-from", args["resourcesFrom"]]
    return words


def preparing(records):
    return [body(d) for d in (current(r) for r in records if r) if d is not None]


def stop(records, root=""):
    stopped, pids = [], []
    for record in records:
        d = current(record)
        if d is None or (root and d.get("root") != root):
            continue
        pid = d.get("pid")
        if isinstance(pid, int) and pid > 0:
            try:
                os.killpg(pid, signal.SIGTERM)
            except OSError:
                pass
            pids.append((record, pid))
        stopped.append({k: d[k] for k in ("command", "file") if d.get(k)})
    deadline = time.time() + GRACE
    while pids and time.time() < deadline:
        pids = [(r, p) for r, p in pids if signal0(p) != "esrch"]
        time.sleep(0.2)
    for record, pid in pids:
        try:
            os.killpg(pid, signal.SIGKILL)
        except OSError:
            pass
        drop(record)
    return stopped


def wait(seconds, records):
    deadline = time.time() + seconds
    while preparing(records):
        if time.time() >= deadline:
            return 1
        time.sleep(0.5)
    return 0


def main(argv):
    cmd, a = argv[0], argv[1:]
    if cmd == "start":
        cut = a.index("--")
        return start(*a[:6], a[cut + 1:])
    if cmd == "run":
        cut = a.index("--")
        return run(*a[:4], a[cut + 1:])
    if cmd == "refuse":
        return refuse(a[0], a[1] if len(a) > 1 else "")
    if cmd == "stop":
        root = ""
        if a and a[0] == "--root":
            root, a = a[1], a[2:]
        print(json.dumps(stop(a, root)))
        return 0
    if cmd == "wait":
        return wait(float(a[0]), a[1:])
    raise SystemExit("unknown command: " + cmd)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
