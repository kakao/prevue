import json
import os
import subprocess
from typing import NamedTuple

from clients.sdk.contract import COMMANDS, SHARED, paths_of
from launcher import prevue_plan as plan
from launcher.call import worker_argv
from launcher.lifecycle import NO_FREE_SEAT, REQUEST_LIMIT, Launcher, sandbox_response
from launcher.prevue_result import exit_code
from launcher.runtime import NETWORK_BLOCKED
from launcher.seats import key_of, key_of_status, object_of, repo_key, repo_root, target_of

FINDS_REPOSITORY = {"doctor", "setup", "warmup", "paths"}
SHARED_NAMES = {arg["name"] for arg in SHARED}


def sandbox_reply(command):
    data = sandbox_response(command)
    return respond(data, 1) if data else None


class Reply(NamedTuple):
    text: str
    code: int = 0
    log: str = ""


def respond(data, code=0, log=""):
    return Reply(json.dumps(data, ensure_ascii=False) if isinstance(data, dict) else data, code, log)


def error(message, code=2, **fields):
    return respond(dict(ok=False, error=message, **fields), code)


class Client:
    def __init__(self, call, port="", spawn=None):
        self.call = call
        self.spawn = spawn
        self.launcher = Launcher(call, spawn or subprocess.run)
        self.seats = self.launcher.seats
        self.port = port or str(call.port_base)
        self.explicit_port = bool(port)
        self.key = ""

    def resolve(self, command, given):
        if self.explicit_port or command in FINDS_REPOSITORY:
            return None
        if command == "stop" and (given.get("all") or given.get("mine")):
            return None
        paths = paths_of(command, given)
        self.key = key_of(paths)
        if not self.key and given.get("project"):
            return error("No Gradle repository at " + given["project"])
        if not self.key:
            root = repo_root(self.call.cwd)
            if root:
                key = repo_key(root)
                seat = self.seats.choose(key)
                if ((seat and key_of_status(self.seats.status(seat))) or command == "previews"
                        or (command == "stop" and self.launcher.preparing(key).exists())):
                    self.key = key
        if self.key:
            port = self.seats.choose(self.key, *target_of(paths))
            if not port:
                return error(NO_FREE_SEAT, 3)
            self.port = port
            return None
        servers = self.seats.live()
        if len(servers) == 1:
            self.port = servers[0][0]
            return None
        if servers:
            return error("Can't tell which repository — point at it with a file path or --project",
                         servers=[{"port": int(port), "repo": repo} for port, _, repo in servers])
        unreachable = self.seats.unreachable()
        if unreachable:
            return error(NETWORK_BLOCKED, 3, unreachable=list(map(int, unreachable)), networkBlocked=True)
        if command == "previews":
            of = given.get("of")
            if of:
                return respond(plan.previews_without_server({"ok": False, "server": False}, of), 3)
        return error("No running server — point at a file path or --project to find that repository's seat", 3)

    def unreachable(self):
        response = self.launcher.unreachable(self.port)
        return respond(response, 3) if isinstance(response, dict) else Reply(response, 3)

    def alive(self):
        return not self.seats.request(self.port, "/status", 2, fail=True)[2]

    def request(self, command, given):
        method, path = (COMMANDS[command]["route"][key] for key in ("method", "path"))
        body, limit = None, 5
        if method == "POST":
            sent = {key: value for key, value in given.items() if key not in SHARED_NAMES}
            if self.call.detail and any(arg["name"] == "detail" for arg in COMMANDS[command]["args"]):
                sent["detail"] = True
            body, limit = json.dumps(dict(sent, by=self.call.by), ensure_ascii=False), REQUEST_LIMIT + given.get("timeout", 0)
        raw, status, rc = self.seats.request(self.port, path, limit, body)
        if rc == 22 and status == "401":
            return error("Cannot authenticate this port. Update Prevue or choose another port.", 3)
        data = object_of(raw)
        if rc or (method == "GET" and status != "200" and "exitCode" not in data):
            return self.unreachable()
        return Reply(raw.rstrip("\n"), exit_code(data, status))

    def viewer(self):
        return plan.viewer_at(self.port, self.call.lang)

    def mark_recent(self):
        self.seats.mark_recent(self.key, self.port)

    def run_lifecycle(self, command, given):
        if self.spawn:
            done = self.work(command, given, self.port, self.key)
            return Reply(done.stdout.rstrip("\n"), done.returncode, done.stderr)
        return respond(*self.launcher.run(command, given, self.port, self.key))

    def work(self, command, given, port, key=""):
        return self.spawn(worker_argv(self.call, command, given, port, key), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          encoding="utf-8", errors="replace")

    def needs_start(self, target):
        root = repo_root(target) if os.path.isfile(target) else None
        if not root:
            return False
        module, problem = plan.locate_module(root, target)
        status = self.seats.status(self.port) if not problem else ""
        return bool(status and not plan.hosts(status, module))

    def with_servers(self, raw):
        return plan.with_servers(raw, self.seats.repo_servers(self.key), self.call.lang) if self.key else raw

    def start_for(self, file, timeout):
        seat, log = self.port if self.explicit_port else "", ""
        if self.spawn:
            done = self.work("autostart", {"file": file, "timeout": timeout}, seat)
            answer = object_of(done.stdout)
            if not answer:
                return Reply(done.stdout, done.returncode or 1, done.stderr), False
            result, code, port, log = answer["result"], answer["code"], answer["port"], done.stderr
        else:
            result, code, port = self.launcher.start_for(file, timeout, seat)
        if port:
            self.port = port
        return respond(result, code, log), port is not None
