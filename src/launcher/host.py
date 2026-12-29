from collections import deque
from contextlib import contextmanager, redirect_stderr, redirect_stdout
import hashlib
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import time

WINDOWS = os.name == "nt"
if WINDOWS:
    from launcher import windows_permissions as permissions, windows_process as processes
else:
    from launcher import posix_permissions as permissions, posix_process as processes

GRADLE_WRAPPER = "gradlew.bat" if WINDOWS else "gradlew"
MCP_COMMAND = "prevue-mcp.cmd" if WINDOWS else "prevue-mcp"
JAVA = "java.exe" if WINDOWS else "java"
ANDROID_SDK = "AppData/Local/Android/Sdk" if WINDOWS else "Library/Android/sdk"
SUPPORTS_AOT = not WINDOWS
BACKGROUND_START_ATTEMPTS = 1 if WINDOWS else 2
BUILD_PATHS = os.path


def build_path(path):
    return BUILD_PATHS.normcase(BUILD_PATHS.normpath(path))


def build_log_needle(repo):
    return None if BUILD_PATHS.sep == "\\" else repo.rstrip("/")


def has_java(home):
    return os.access(os.path.join(home, "bin", JAVA), os.X_OK) and (
        not WINDOWS or os.path.isfile(os.path.join(home, "lib", "jvm.cfg")))


def jdk_search(env):
    found = [env["JAVA_HOME"]] if env.get("JAVA_HOME") else []
    if WINDOWS:
        studio = os.path.join(env.get("ProgramFiles", r"C:\Program Files"), "Android", "Android Studio", "jbr")
        return [studio], found
    home = env.get("HOME", os.path.expanduser("~"))
    studio = "Applications/Android Studio.app/Contents/jbr/Contents/Home"
    brews = [env["HOMEBREW_PREFIX"]] if env.get("HOMEBREW_PREFIX") else ["/opt/homebrew", "/usr/local"]
    found.extend([os.path.join(home, "Library/Java/JavaVirtualMachines/*/Contents/Home"),
                  "/Library/Java/JavaVirtualMachines/*/Contents/Home"])
    found.extend(os.path.join(b, "opt/openjdk*/libexec/openjdk.jdk/Contents/Home") for b in brews)
    found.append(os.path.join(env.get("SDKMAN_DIR") or os.path.join(home, ".sdkman"), "candidates/java/*"))
    return ["/" + studio, os.path.join(home, studio)], found


def gradle_command(directory):
    return str(Path(directory) / GRADLE_WRAPPER) if WINDOWS else "./gradlew"


def server_jvm_args():
    if WINDOWS:
        return ["-Dstdout.encoding=UTF-8", "-Dstderr.encoding=UTF-8", "--enable-native-access=ALL-UNNAMED"]
    return []


def toolchain_env(java):
    env = dict(os.environ, JAVA_HOME=java)
    if WINDOWS:
        env["HOME"] = str(Path.home())
    return env


def android_sdk():
    return Path(os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT") or Path.home() / ANDROID_SDK)


def android_env(**settings):
    env = dict(os.environ, **settings)
    if WINDOWS and "ANDROID_HOME" not in env:
        sdk = android_sdk()
        if sdk.is_dir():
            env["ANDROID_HOME"] = str(sdk)
    return env


def open_browser(url):
    if WINDOWS:
        os.startfile(url)
        return True
    command = shutil.which("open") or shutil.which("xdg-open")
    return bool(command and subprocess.run([command, url], stdout=subprocess.DEVNULL,
                                           stderr=subprocess.DEVNULL).returncode == 0)


def start_owned(argv, **options):
    if WINDOWS:
        return processes.OwnedProcess(argv, **options)
    return processes.start_owned(argv, **options)


def release_owned(child):
    if WINDOWS:
        child.close_job()


def cancel_late_job(child):
    if WINDOWS:
        child.terminate()


def runner_state(pid, started):
    if processes.signal0(pid) == "esrch":
        return "gone"
    if WINDOWS:
        observed = processes.start_time(pid)
        if observed is None or not isinstance(started, int):
            return "unknown"
        if observed != started:
            return "gone"
    return "running"


def worker_stop_file(record):
    if WINDOWS:
        pid = os.getpid()
        return processes.stop_marker(record, pid, processes.start_time(pid))
    return None


def request_background_stop(record, pid, started):
    valid = isinstance(pid, int) and pid > 0
    if not WINDOWS:
        if valid:
            processes.stop_background(pid)
        return ("running" if valid else "gone"), None
    state = runner_state(pid, started) if valid else "unknown"
    if state != "running":
        return state, None
    marker = processes.stop_marker(record, pid, started)
    try:
        Path(marker).touch()
    except OSError:
        return "unknown", None
    return "running", marker


def timeout_background():
    if not WINDOWS:
        processes.stop_background(os.getpgrp())


def stop_worker(child):
    if not WINDOWS:
        return False
    child.terminate()
    child.wait()
    return True


@contextmanager
def background_output(log):
    if not WINDOWS:
        yield
        return
    if sys.stdin.buffer.read(1) != b"1":
        sys.exit(1)
    with open(log, "w") as output, redirect_stdout(output), redirect_stderr(output):
        yield


def boot_time():
    if sys.platform.startswith("linux"):
        try:
            with open("/proc/stat") as stream:
                for line in stream:
                    if line.startswith("btime "):
                        return float(line.split()[1])
        except (OSError, ValueError, IndexError):
            pass
        clock = getattr(time, "CLOCK_BOOTTIME", None)
    elif sys.platform == "darwin":
        clock = getattr(time, "CLOCK_MONOTONIC", None)
    else:
        return None
    try:
        return time.time() - time.clock_gettime(clock) if clock is not None else None
    except (AttributeError, OSError, ValueError):
        return None


def command_of(pid):
    if WINDOWS:
        return None
    if os.path.isdir("/proc/self"):
        try:
            with open("/proc/%d/cmdline" % pid, "rb") as stream:
                return stream.read().replace(b"\0", b" ").decode("utf-8", "replace")
        except OSError:
            return None
    try:
        result = subprocess.run(["ps", "-ww", "-o", "command=", "-p", str(pid)],
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return None
    out = result.stdout.decode("utf-8", "replace").strip()
    return out if result.returncode == 0 and out else None


def terminate_server(pid, *, force=False):
    if WINDOWS:
        return False
    return processes.terminate_server(pid, force=force)


def process_start(pid):
    return processes.start_time(pid) if WINDOWS else None


def read_pid_file(path):
    return permissions.read_text(path) if WINDOWS else permissions.read_pid_file(path)


def write_pid(path, pid, write_private):
    if not WINDOWS:
        path.write_text(f"{pid}\n")
        return
    started = processes.start_time(pid)
    write_private(path, f"{pid} {started}\n" if started is not None else f"{pid}\n")


def tail(path, count):
    if not WINDOWS:
        result = subprocess.run(["tail", "-n", str(count), str(path)], stdout=subprocess.PIPE, text=True)
        return result.stdout.rstrip("\n"), result.returncode
    try:
        with path.open(encoding="utf-8", errors="replace") as lines:
            return "".join(deque(lines, maxlen=count)).rstrip("\n") if count else "", 0
    except (OSError, ValueError):
        return "", 1


def checksum(data):
    if WINDOWS:
        return hashlib.sha256(data).hexdigest()[:16]
    return subprocess.run(["cksum"], input=data, stdout=subprocess.PIPE, check=True).stdout.split()[0].decode()


def jar_checksums(jar, bridge):
    if WINDOWS:
        return "".join(checksum(item.read_bytes()) for item in (jar, bridge)).encode()
    return subprocess.run(["cksum", str(jar), str(bridge)], stdout=subprocess.PIPE, check=False).stdout


def size_mb(path):
    if WINDOWS:
        return round(sum(os.path.getsize(os.path.join(root, name)) for root, _, files in os.walk(path)
                         for name in files) / (1024 * 1024))
    out = subprocess.run(["du", "-sk", path], capture_output=True, text=True).stdout.split()
    return round(int(out[0]) / 1024) if out else None


def repo_key(repo):
    if WINDOWS:
        root = os.path.normcase(os.path.normpath(repo))
        return "win-" + hashlib.sha256(os.fsencode(root)).hexdigest()
    return repo.lstrip("/").replace("/", "_")


def port_known_unused(port):
    if not WINDOWS:
        return False
    try:
        with socket.socket() as candidate:
            candidate.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            candidate.bind(("127.0.0.1", port))
        return True
    except OSError:
        return False
