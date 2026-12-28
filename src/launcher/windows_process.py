import _winapi
import ctypes as c
from ctypes import wintypes as w
import os
import subprocess
import sys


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

OPEN_FOR_JOB = 0x0101
QUERY_LIMITED_INFORMATION = 0x1000
WINDOWS_EPOCH_MS = 11644473600000
JOB_EXTENDED_LIMITS = 9
JOB_BREAKAWAY_OK = 0x00000800
CREATE_BREAKAWAY_FROM_JOB = 0x01000000
DETACHED_PROCESS = 0x00000008
OWNED_JOB = "_PREVUE_OWNED_JOB"
START = "import subprocess, sys; sys.exit(subprocess.call(sys.argv[1:], stdin=subprocess.DEVNULL) if sys.stdin.buffer.read(1) else 1)"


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
            raise c.WinError(c.get_last_error())

    def close_job(self):
        _winapi.CloseHandle(self.job)
