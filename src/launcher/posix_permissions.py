import os
from pathlib import Path
import stat
import tempfile


def ensure_directory(folder, *, private, create=True):
    if create:
        folder.mkdir(mode=0o700, parents=not private, exist_ok=True)
    info = folder.lstat()
    mask = 0o077 if private else 0o022
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & mask:
        raise PermissionError("Prevue authentication directory must be private" if private else "Unsafe Prevue server directory")


def check_private_file(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o600:
        raise PermissionError("Unsafe Prevue authentication file")


def private_output(path):
    output = tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False)
    return Path(output.name), output


replace_file = os.replace


def read_text(path):
    return path.read_text(encoding="utf-8")


def read_pid_file(path):
    with open(path, encoding="utf-8", errors="replace") as stream:
        return stream.read()
