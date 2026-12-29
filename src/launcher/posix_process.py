import json
import os
import signal
import subprocess
import threading
import time


def terminate_server(pid, *, force):
    for sig in (signal.SIGTERM, signal.SIGKILL):
        try:
            os.kill(pid, sig)
        except ProcessLookupError:
            return True
        except OSError:
            return False
        if not force:
            return True
        for _ in range(20):
            if signal0(pid) == "esrch":
                return True
            time.sleep(0.25)
    return False


def service_options(env=None):
    return {"start_new_session": True, "env": env}


def start_owned(argv, **options):
    return subprocess.Popen(argv, stdin=subprocess.DEVNULL, **options)


def signal0(pid):
    try:
        os.kill(pid, 0)
        return "ok"
    except PermissionError:
        return "eperm"
    except (ProcessLookupError, OverflowError):
        return "esrch"


def terminate(child):
    os.killpg(child.pid, signal.SIGTERM)


def signal_group(pid, number):
    try:
        os.killpg(pid, number)
    except OSError:
        pass


def cancel_job(child, grace):
    def send(number):
        if child.poll() is None:
            signal_group(child.pid, number)

    send(signal.SIGTERM)
    timer = threading.Timer(grace, send, (signal.SIGKILL,))
    timer.daemon = True
    timer.start()


def start_background(record, argv, details):
    try:
        fd = os.open(record, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
    except FileExistsError:
        return False
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream, open(details["log"], "w") as out:
            runner = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=out,
                                      stderr=subprocess.STDOUT, **service_options())
            details["pid"] = runner.pid
            json.dump(details, stream, ensure_ascii=False)
    except OSError:
        try:
            os.unlink(record)
        except OSError:
            pass
        raise
    return True


def stop_background(pid):
    signal_group(pid, signal.SIGTERM)


def kill_background(pid):
    signal_group(pid, signal.SIGKILL)
