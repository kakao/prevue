import os
from pathlib import Path
import shutil
import subprocess
import time

from launcher.jdk_find import version
from launcher.seats import read


def mtime(path):
    try:
        return path.stat().st_mtime
    except OSError:
        return 0


def checksum(data):
    if os.name == "nt":
        import hashlib
        return hashlib.sha256(data).hexdigest()[:16]
    return subprocess.run(["cksum"], input=data, stdout=subprocess.PIPE, check=True).stdout.split()[0].decode()


def archive_log(log):
    if not log.is_file() or not log.stat().st_size:
        return
    stamp = time.strftime("%Y%m%d-%H%M%S", time.localtime(mtime(log)))
    target = log.with_suffix(f".{stamp}.log")
    if target.exists():
        target = log.with_suffix(f".{stamp}-{os.getpid()}.log")
    try:
        log.replace(target)
    except OSError:
        return
    for previous in sorted(log.parent.glob(f"{log.stem}.*.log"), key=mtime, reverse=True)[3:]:
        previous.unlink(missing_ok=True)


def cache_args(java, args, directory):
    if os.name == "nt" or os.environ.get("PREVUE_AOT", "1") == "0":
        return [], None, None
    release = version(java)
    if release is None or release[0] < 25:
        return [], None, None
    try:
        directory.mkdir(parents=True, exist_ok=True)
    except OSError:
        return [], None, None
    release_sum = subprocess.run(["cksum"], input=(Path(java) / "release").read_bytes(),
                                 stdout=subprocess.PIPE, check=True).stdout
    key = checksum(os.fsencode("\n".join([java, *args]) + "\n") + release_sum)
    cache = directory / f"{key}.aot"
    output = cache.with_suffix(".aot.tmp")
    config = cache.with_suffix(".aot.tmp.config")
    lock = directory / f"{key}.training"
    if lock.is_dir():
        pid = read(lock / "pid").strip()
        if pid and pid.isdecimal():
            try:
                cmd = subprocess.run(["ps", "-p", pid, "-o", "command="], capture_output=True, text=True).stdout
            except OSError:
                cmd = ""
            if f"-XX:AOTCacheOutput={output}" not in cmd:
                try:
                    started = int(read(lock / "started").strip() or 0)
                    if output.is_file() and output.stat().st_size and mtime(output) - started >= 30:
                        output.replace(cache)
                except (OSError, ValueError):
                    pass
                shutil.rmtree(lock, ignore_errors=True)
                output.unlink(missing_ok=True)
                config.unlink(missing_ok=True)
        elif not pid and time.time() - mtime(lock) > 60:
            shutil.rmtree(lock, ignore_errors=True)
    for item in directory.iterdir():
        if (not item.name.startswith(f"{key}.") and item.name.endswith((".aot", ".aot.tmp", ".aot.tmp.config", ".training"))
                and time.time() - mtime(item) >= 172800):
            if item.is_dir():
                shutil.rmtree(item, ignore_errors=True)
            else:
                item.unlink(missing_ok=True)
    flags = ["-XX:+UnlockDiagnosticVMOptions", "-XX:-AOTRecordTraining", "-XX:-AOTClassLinking"]
    if cache.is_file() and cache.stat().st_size:
        cache.touch()
        return [*flags, f"-XX:AOTCache={cache}"], cache, None
    try:
        lock.mkdir()
    except OSError:
        return [], None, None
    (lock / "started").write_text(f"{int(time.time())}\n")
    return [*flags, f"-XX:AOTCacheOutput={output}"], None, lock
