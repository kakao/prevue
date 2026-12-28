import os
import signal
import subprocess
import threading
import time

from launcher.owned_process import release_owned, start_owned

GRACE_SECONDS = 3
DRAIN_SECONDS = 5
POLL_SECONDS = 1


class Stopped(Exception):
    pass


class TimedOut(Stopped):
    pass


def signal_group(child, number):
    if child.poll() is not None:
        return
    try:
        os.killpg(child.pid, number)
    except OSError:
        pass


class Job:
    def __init__(self):
        self.lock = threading.Lock()
        self.child = None
        self.stopped_at = None
        self.deadline = None
        self.cancelled = False

    def limit(self, seconds):
        self.deadline = time.monotonic() + seconds

    def stop(self):
        with self.lock:
            if self.stopped_at is None:
                self.stopped_at = time.monotonic()
                if self.child is not None:
                    self.end(self.child)

    def end(self, child):
        if os.name == "nt":
            child.terminate()
            return
        signal_group(child, signal.SIGTERM)
        timer = threading.Timer(GRACE_SECONDS, signal_group, (child, signal.SIGKILL))
        timer.daemon = True
        timer.start()

    def late(self):
        return self.deadline is not None and time.monotonic() >= self.deadline

    def check(self):
        if self.stopped_at is not None:
            raise Stopped
        if self.late():
            raise TimedOut

    def run(self, argv, **options):
        with self.lock:
            self.check()
            child = self.child = start_owned(argv, start_new_session=True, **options)
        try:
            stdout, stderr = self.finish(child)
            with self.lock:
                if os.name == "nt" and self.stopped_at is None and self.late():
                    self.end(child)
                self.check()
                return subprocess.CompletedProcess(argv, child.returncode, stdout, stderr)
        finally:
            with self.lock:
                self.child = None
                release_owned(child)

    def finish(self, child):
        ended = None
        while True:
            wait = POLL_SECONDS if self.deadline is None else max(0.01, min(POLL_SECONDS, self.deadline - time.monotonic()))
            try:
                return child.communicate(timeout=POLL_SECONDS if ended else wait)
            except subprocess.TimeoutExpired:
                if ended is None and self.stopped_at is not None:
                    ended = self.stopped_at
                if ended is None and self.late():
                    ended = time.monotonic()
                    self.end(child)
                if ended is not None and time.monotonic() - ended > GRACE_SECONDS + DRAIN_SECONDS:
                    for pipe in (child.stdout, child.stderr):
                        if pipe:
                            pipe.close()
                    child.wait()
                    self.check()
                    raise TimedOut
