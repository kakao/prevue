import _winapi
import ctypes as c
from ctypes import wintypes as w
import json
import os
import subprocess
import sys
import tempfile


kernel = c.WinDLL("kernel32", use_last_error=True)


def bind(name, result, *arguments):
    function = getattr(kernel, name)
    function.argtypes = arguments
    function.restype = result
    return function


class JobLimits(c.Structure):
    _fields_ = [("process_time", c.c_longlong), ("job_time", c.c_longlong), ("flags", w.DWORD),
                ("min_working_set", c.c_size_t), ("max_working_set", c.c_size_t), ("processes", w.DWORD),
                ("affinity", c.c_size_t), ("priority", w.DWORD), ("scheduling", w.DWORD)]


class ExtendedJobLimits(c.Structure):
    _fields_ = [("basic", JobLimits), ("io", c.c_ulonglong * 6), ("process_memory", c.c_size_t),
                ("job_memory", c.c_size_t), ("peak_process", c.c_size_t), ("peak_job", c.c_size_t)]


create_job = bind("CreateJobObjectW", w.HANDLE, c.c_void_p, w.LPCWSTR)
assign_job = bind("AssignProcessToJobObject", w.BOOL, w.HANDLE, w.HANDLE)
set_job_limits = bind("SetInformationJobObject", w.BOOL, w.HANDLE, c.c_int, c.c_void_p, w.DWORD)
terminate_job = bind("TerminateJobObject", w.BOOL, w.HANDLE, w.UINT)
get_times = bind("GetProcessTimes", w.BOOL, w.HANDLE, *([c.POINTER(w.FILETIME)] * 4))

SYNCHRONIZE = 0x00100000
ERROR_INVALID_PARAMETER = 87
OPEN_FOR_JOB = 0x0101
QUERY_LIMITED_INFORMATION = 0x1000
WINDOWS_EPOCH_MS = 11644473600000
JOB_EXTENDED_LIMITS = 9
JOB_BREAKAWAY_OK = 0x00000800
JOB_KILL_ON_CLOSE = 0x00002000
CREATE_BREAKAWAY_FROM_JOB = 0x01000000
DETACHED_PROCESS = 0x00000008
OWNED_JOB = "_PREVUE_OWNED_JOB"
START = "import subprocess, sys; sys.exit(subprocess.call(sys.argv[1:], stdin=subprocess.DEVNULL) if sys.stdin.buffer.read(1) else 1)"


def signal0(pid):
    if not 0 < pid <= 0xffffffff:
        return "esrch"
    try:
        handle = _winapi.OpenProcess(SYNCHRONIZE, False, pid)
    except PermissionError:
        return "eperm"
    except OSError as error:
        return "esrch" if error.winerror == ERROR_INVALID_PARAMETER else "unknown"
    try:
        return "ok" if _winapi.WaitForSingleObject(handle, 0) == _winapi.WAIT_TIMEOUT else "esrch"
    finally:
        _winapi.CloseHandle(handle)


def service_options(env=None):
    env = dict(os.environ if env is None else env)
    flags = DETACHED_PROCESS
    if env.pop(OWNED_JOB, None):
        flags |= CREATE_BREAKAWAY_FROM_JOB
    return {"creationflags": flags, "env": env}


def stop_marker(record, pid, started):
    return f"{record}.{pid}.{started}.stop"


def start_background(record, argv, details):
    runner = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                              stderr=subprocess.DEVNULL, **service_options())
    with runner.stdin:
        started = start_time(runner.pid)
        if started is None:
            raise OSError("Couldn't identify the background preparation process")
        details.update(pid=runner.pid, processStarted=started)
        stream = tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=os.path.dirname(record), delete=False)
        try:
            with stream:
                json.dump(details, stream, ensure_ascii=False)
            os.rename(stream.name, record)
        except FileExistsError:
            os.unlink(stream.name)
            return False
        except OSError:
            os.unlink(stream.name)
            raise
        try:
            os.write(runner.stdin.fileno(), b"1")
        except OSError:
            os.unlink(record)
            raise
    return True


def terminate(child):
    child.terminate()


def cancel_job(child, grace):
    child.terminate()


def start_time(pid):
    try:
        handle = _winapi.OpenProcess(QUERY_LIMITED_INFORMATION, False, pid)
    except OSError:
        return None
    try:
        times = [w.FILETIME() for _ in range(4)]
        if not get_times(handle, *(c.byref(t) for t in times)):
            return None
        creation = times[0]
        ticks = (creation.dwHighDateTime << 32) | creation.dwLowDateTime
        return ticks // 10_000 - WINDOWS_EPOCH_MS
    finally:
        _winapi.CloseHandle(handle)


class OwnedProcess:
    def __init__(self, argv, **options):
        self.job = create_job(None, None)
        if not self.job:
            raise c.WinError(c.get_last_error())
        try:
            limits = ExtendedJobLimits()
            limits.basic.flags = JOB_BREAKAWAY_OK
            if not set_job_limits(self.job, JOB_EXTENDED_LIMITS, c.byref(limits), c.sizeof(limits)):
                raise c.WinError(c.get_last_error())
            environment = dict(options.pop("env", None) or os.environ, **{OWNED_JOB: "1"})
            self.child = subprocess.Popen([sys.executable, "-c", START, *argv], stdin=subprocess.PIPE,
                                          env=environment, **options)
            try:
                handle = _winapi.OpenProcess(OPEN_FOR_JOB, False, self.child.pid)
                try:
                    if not assign_job(self.job, handle):
                        raise c.WinError(c.get_last_error())
                finally:
                    _winapi.CloseHandle(handle)
                os.write(self.child.stdin.fileno(), b"1")
            except OSError:
                self.child.terminate()
                self.child.wait()
                raise
            finally:
                self.child.stdin.close()
                self.child.stdin = None
        except BaseException:
            self.close_job()
            raise

    def __getattr__(self, name):
        return getattr(self.child, name)

    def terminate(self):
        if not terminate_job(self.job, 1):
            error = c.WinError(c.get_last_error())
            limits = ExtendedJobLimits()
            limits.basic.flags = JOB_BREAKAWAY_OK | JOB_KILL_ON_CLOSE
            set_job_limits(self.job, JOB_EXTENDED_LIMITS, c.byref(limits), c.sizeof(limits))
            raise error

    def close_job(self):
        _winapi.CloseHandle(self.job)
