import hashlib
import json
import os
from pathlib import Path
import re
import subprocess

from launcher import prevue_plan as plan, server_records

PORT_SPAN = 100


def read(path):
    try:
        return path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def object_of(raw):
    try:
        value = json.loads(raw)
        return value if isinstance(value, dict) else {}
    except ValueError:
        return {}


def request(port, path, timeout, body=None, fail=False, run=subprocess.run):
    command = ["curl", "-sS", "-m", str(timeout), "-w", "\n%{http_code}"]
    if fail:
        command.append("-f")
    if body is not None:
        command += ["-H", "Content-Type: application/json", "-d", body]
    command.append(f"http://127.0.0.1:{port}{path}")
    result = run(command, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, encoding="utf-8", errors="replace")
    raw, _, code = result.stdout.rpartition("\n")
    return raw, code, result.returncode


def repo_key(path):
    return str(path).replace("/", "_").removeprefix("_")


def working_directory():
    actual = os.getcwd()
    logical = os.environ.get("PWD", "")
    if os.path.isabs(logical):
        try:
            if os.path.samefile(logical, actual):
                return logical
        except OSError:
            pass
    return actual


def absolute(path, existing=True):
    if not os.path.isabs(path):
        path = os.path.join(working_directory(), path)
    if len(path) > 1:
        path = path.rstrip("/") or "/"
    if existing and os.path.isdir(path):
        return os.path.abspath(path)
    parent, name = os.path.split(path.rstrip("/"))
    if not os.path.isdir(parent or "."):
        return None
    return os.path.join(os.path.abspath(parent or "."), name)


def repo_root(path):
    found = absolute(path)
    if found is None:
        return None
    folder = Path(found)
    if not folder.is_dir():
        folder = folder.parent
    for parent in (folder, *folder.parents):
        if os.access(parent / "gradlew", os.X_OK):
            return str(parent)
    return None


def key_of_status(raw):
    overlay = object_of(raw).get("overlay")
    match = re.search(r"/\.prevue/projects/([^/]+)/", overlay) if isinstance(overlay, str) else None
    return match[1] if match else ""


def key_of(paths):
    for path in paths:
        if not os.path.exists(path):
            continue
        dump = re.search(r"/\.prevue/projects/([^/]+)/", path)
        if dump:
            return dump[1]
        root = repo_root(path)
        if root:
            return repo_key(root)
    return ""


def target_of(paths):
    for path in paths:
        if not os.path.isfile(path):
            continue
        if "/.prevue/projects/" in path and path.endswith(".json"):
            value = object_of(read(Path(path)))
            if value:
                return value.get("project", ""), value.get("variant", "")
            continue
        root = repo_root(path)
        if root:
            module, error = plan.locate_module(root, absolute(path))
            if not error:
                return module, ""
    return "", ""


def start_paths(arguments):
    return [arguments[name] for name in ("classpath", "resourcesFrom", "show") if arguments.get(name)]


class Seats:
    def __init__(self, root, home, port_base, run=subprocess.run):
        self.root = str(root)
        self.directory = home / "servers"
        self.port_base = port_base
        self.run = run

    def request(self, port, path, timeout, body=None, fail=False):
        return request(port, path, timeout, body, fail, self.run)

    def ports(self):
        return [p.name[7:-4] for p in sorted(self.directory.glob("server-*.pid")) if p.exists()]

    def status(self, port, timeout=2):
        raw, _, rc = self.request(port, "/status", timeout, fail=True)
        return "" if rc else raw.replace("\n", "")

    def repo_servers(self, key, timeout=2, any_version=False):
        return plan.own(self.any_repo_servers(key, timeout), self.root, any_version)

    def any_repo_servers(self, key, timeout=2):
        rows = []
        for port in self.ports():
            raw = self.status(port, timeout)
            if raw and key_of_status(raw) == key:
                rows.append(f"{port}\t{raw}")
        return rows

    def live(self):
        rows = []
        for port in self.ports():
            raw = self.status(port)
            key = key_of_status(raw)
            if key:
                rows.append((port, key, object_of(raw).get("repo") or key))
        return rows

    def alive(self, ports=None, clean=False):
        return server_records.scan(str(self.directory), ports=ports, boot=server_records.boot_time(), clean=clean)

    def unreachable(self, ports=None):
        return [port for port, _ in self.alive(ports) if not self.status(port)]

    def choose(self, key, module="", variant=""):
        recent = read(self.directory / f"recent-{key}").rstrip("\n")
        chosen = plan.seat(self.repo_servers(key), module, variant, recent)
        if not chosen and self.alive():
            chosen = plan.seat(self.repo_servers(key, 10), module, variant, recent)
        if chosen:
            return chosen
        digest = hashlib.sha256(os.fsencode(key)).hexdigest()[:8]
        start = int(digest, 16)
        for offset in range(10):
            port = str(self.port_base + (start + offset) % PORT_SPAN)
            raw, _, rc = self.request(port, "/status", 2, fail=True)
            if rc != 28 and not key_of_status(raw.replace("\n", "")):
                return port
        return None

    def mark_recent(self, key, port):
        if key:
            try:
                (self.directory / f"recent-{key}").write_text(port)
            except OSError:
                pass
