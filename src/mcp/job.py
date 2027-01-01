import subprocess
import threading
import time

from launcher import host

GRACE_SECONDS = 3
DRAIN_SECONDS = 5
POLL_SECONDS = 1


class Stopped(Exception):
    pass


class TimedOut(Stopped):
    pass


class Job:
    def __init__(self):
        self.lock = threading.Lock()
        self.child = None
        self.stopped_at = None
        self.stop_error = None
        self.deadline = None
        self.cancelled = False

    def limit(self, seconds):
        self.deadline = time.monotonic() + seconds

    def stop(self):
        with self.lock:
            if self.stopped_at is None:
                self.stopped_at = time.monotonic()
                if self.child is not None:
                    try:
                        self.end(self.child)
                    except OSError as error:
                        self.stop_error = error

    def end(self, child):
        host.processes.cancel_job(child, GRACE_SECONDS)

    def late(self):
        return self.deadline is not None and time.monotonic() >= self.deadline

    def check(self):
        if self.stop_error is not None:
            raise self.stop_error
        if self.stopped_at is not None:
            raise Stopped
        if self.late():
            raise TimedOut

    def run(self, argv, **options):
        with self.lock:
            self.check()
            child = self.child = host.start_owned(argv, start_new_session=True, **options)
        try:
            stdout, stderr = self.finish(child)
            with self.lock:
                if self.stopped_at is None and self.late():
                    host.cancel_late_job(child)
                self.check()
                return subprocess.CompletedProcess(argv, child.returncode, stdout, stderr)
        finally:
            with self.lock:
                self.child = None
                host.release_owned(child)

    def finish(self, child):
        ended = None
        while True:
            wait = POLL_SECONDS if self.deadline is None else max(0.01, min(POLL_SECONDS, self.deadline - time.monotonic()))
            try:
                return child.communicate(timeout=POLL_SECONDS if ended else wait)
            except subprocess.TimeoutExpired:
                with self.lock:
                    if self.stop_error is not None:
                        raise self.stop_error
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
