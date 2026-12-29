import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from typing import NamedTuple

from launcher import auth, host, prevue_plan as plan, server_records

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


def repo_key(path):
    return plan.repo_key(str(path))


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
        if os.access(parent / host.GRADLE_WRAPPER, os.X_OK):
            return str(parent)
    return None


def dump_key(path):
    match = re.search(r"/\.prevue/projects/([^/]+)/", os.path.normcase(str(path)).replace(os.sep, "/"))
    return match[1] if match else ""


def key_of_status(raw):
    overlay = object_of(raw).get("overlay")
    return dump_key(overlay) if isinstance(overlay, str) else ""


def key_of(paths):
    for path in paths:
        if not os.path.exists(path):
            continue
        dump = dump_key(path)
        if dump:
            return dump
        root = repo_root(path)
        if root:
            return repo_key(root)
    return ""


def target_of(paths):
    for path in paths:
        if not os.path.isfile(path):
            continue
        if os.path.normcase(str(path)).endswith(".json") and dump_key(path):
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


class PreviousServer(NamedTuple):
    port: str
    key: str
    root: str


class Seats:
    def __init__(self, root, home, port_base, run=subprocess.run):
        self.root = str(root)
        self.directory = home / "servers"
        self.port_base = port_base
        self.run = run

    def request(self, port, path, timeout, body=None, fail=False):
        if self.run is subprocess.run:
            return auth.request(self.directory, port, path, timeout, body, fail)
        values = json.dumps([str(self.directory), port, path, timeout, body, fail])
        result = self.run([sys.executable, auth.__file__, values], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        raw, _, code = result.stdout.rpartition("\n")
        return raw, code, result.returncode

    def checked_request(self, *args, **kwargs):
        raw, status, rc = self.request(*args, **kwargs)
        if status == "401":
            raise auth.AuthenticationFailed()
        return raw, status, rc

    def ports(self):
        return [p.name[7:-4] for p in sorted(self.directory.glob("server-*.pid")) if p.exists()]

    def status(self, port, timeout=2, *, selected=False):
        request = self.checked_request if selected else self.request
        raw, _, rc = request(port, "/status", timeout, fail=True)
        return "" if rc else raw.replace("\n", "")

    def repo_servers(self, key, timeout=2, any_version=False):
        return plan.own(self.any_repo_servers(key, timeout), self.root, any_version)

    def any_repo_servers(self, key, timeout=2):
        return self.probe(key, timeout)[0]

    def probe(self, key, timeout):
        rows, rejected = [], []
        for port in self.ports():
            raw, status, rc = self.request(port, "/status", timeout, fail=True)
            if status == "401":
                rejected.append(port)
            elif not rc and raw and key_of_status(raw) == key:
                rows.append(port + "\t" + raw.replace("\n", ""))
        return rows, rejected

    def live(self):
        rows = []
        for port in self.ports():
            raw = self.status(port)
            key = key_of_status(raw)
            if key:
                rows.append((port, key, object_of(raw).get("repo") or key))
        return rows

    def alive(self, ports=None, clean=False):
        return server_records.scan(str(self.directory), ports=ports, boot=host.boot_time(), clean=clean)

    def unreachable(self, ports=None):
        previous = {seat.port for seat in self.unauthenticated()}
        return [port for port, _ in self.alive(ports) if not self.status(port)
                and not (port in previous and self.request(port, "/status", 2)[1] == "401")]

    def unauthenticated(self):
        found = []
        for port, state in self.alive():
            if state != "server" or auth.claimed(self.directory, port):
                continue
            pid = read(self.directory / f"server-{port}.pid").strip()
            command = host.command_of(int(pid)) if pid.isdecimal() else None
            if not command or host.processes.signal0(int(pid)) != "ok" or not server_records.ours(command, int(port)):
                continue
            project = re.search(r" --classpath .*?/\.prevue/projects/([^/]+)/", command)
            root = re.search(r" --root (.+?)(?= --[a-z]|\s*$)", command)
            if project and root:
                found.append(PreviousServer(port, project[1], root[1]))
        return found

    def refused(self, port, key, recent):
        if port in {seat.port for seat in self.unauthenticated()}:
            return False
        folder = auth.selected(self.directory, port)
        try:
            owner = json.loads(read(folder / "target")) if folder else None
        except ValueError:
            owner = None
        if isinstance(owner, list) and len(owner) == 4 and isinstance(owner[0], str):
            return owner[-1] == key and plan.same_installation(self.root, owner[0])
        return port == recent and self.alive({port})

    def choose(self, key, module="", variant=""):
        recent = read(self.directory / f"recent-{key}").rstrip("\n")
        for timeout in (2, 10):
            rows, rejected = self.probe(key, timeout)
            chosen = plan.seat(plan.own(rows, self.root), module, variant, recent)
            if not module and recent in rejected and self.refused(recent, key, recent):
                raise auth.AuthenticationFailed()
            if chosen:
                return chosen
            if not self.alive():
                break
        if any(self.refused(port, key, recent) for port in rejected):
            raise auth.AuthenticationFailed()
        digest = hashlib.sha256(os.fsencode(key)).hexdigest()[:8]
        start = int(digest, 16)
        for offset in range(10):
            port = str(self.port_base + (start + offset) % PORT_SPAN)
            raw, _, rc = self.request(port, "/status", 2, fail=True)
            if rc == 7:
                return port
        return None

    def mark_recent(self, key, port):
        if key:
            try:
                (self.directory / f"recent-{key}").write_text(port)
            except OSError:
                pass
