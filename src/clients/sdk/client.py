import json
import os
from typing import NamedTuple

from clients.sdk.contract import COMMANDS, SHARED, Refusal, parse
from launcher import prevue_plan as plan
from launcher.lifecycle import Launcher, open_viewer, sandbox_response, wait_view
from launcher.locations import DIST, HELP
from launcher.prevue_result import envelope
from launcher.runtime import NETWORK_BLOCKED, UsageError
from launcher.seats import key_from_args, key_of_status, object_of, repo_key, repo_root, request, target_of_args, working_directory


FINDS_REPOSITORY = {"doctor", "setup", "warmup", "paths"}


def sandbox_reply(command):
    data = sandbox_response(command)
    return respond(data, 1) if data else None


def previews_of(data, name, code):
    return plan.previews_of(data, name, code)


def redirected(command, words):
    other = COMMANDS[command]["insteadOf"]
    if not other:
        return None
    own = {arg.get("flag") for arg in COMMANDS[command]["args"]}
    try:
        given = parse(other["command"], [word for word in words if word not in own])
    except Refusal:
        return None
    if not set(given) - {arg["name"] for arg in SHARED}:
        return None
    return respond(plan.runnable({"ok": False, "error": other["reason"], "nextCall": plan.call(other["command"], **given)}), 2)


class Reply(NamedTuple):
    text: str
    code: int = 0


def respond(data, code=0):
    return Reply(json.dumps(data, ensure_ascii=False), code)


def error(message, code=2, **fields):
    return respond(dict(ok=False, error=message, **fields), code)


class Client:
    def __init__(self, port_base, port, explicit_port):
        self.launcher = Launcher(port_base)
        self.seats = self.launcher.seats
        self.port = port
        self.explicit_port = explicit_port
        self.key = ""

    @property
    def base(self):
        return f"http://127.0.0.1:{self.port}"

    def resolve(self, command, args):
        if self.explicit_port or command in FINDS_REPOSITORY:
            return None
        if command == "stop" and args[:1] in (["--all"], ["--mine"]):
            return None
        self.key = key_from_args(args)
        if not self.key and "--project" in args:
            return error("No Gradle repository at " + args[args.index("--project") + 1])
        if not self.key:
            root = repo_root(working_directory())
            if root:
                key = repo_key(root)
                seat = self.seats.choose(key)
                if ((seat and key_of_status(self.seats.status(seat))) or command == "previews"
                        or (command == "stop" and self.launcher.preparing(key).exists())):
                    self.key = key
        if self.key:
            port = self.seats.choose(self.key, *target_of_args(args))
            if not port:
                return error("No free seat — all ten seats are held by other repositories. Give one with --port", 3)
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
            of = next((b for a, b in zip(args, args[1:]) if a == "--of"), "")
            if of:
                return respond(*plan.previews_of({"ok": False, "server": False}, of, 3))
        return error("No running server — point at a file path or --project to find that repository's seat", 3)

    def unreachable(self):
        response = self.launcher.unreachable(self.port)
        return respond(response, 3) if isinstance(response, dict) else Reply(response, 3)

    def get(self, path, timeout=5, fail=True):
        return request(self.port, path, timeout, fail=fail)

    def post(self, path, fields):
        body = json.dumps(dict(fields, by=os.environ.get("PREVUE_BY") or "cli"), ensure_ascii=False)
        raw, status, rc = request(self.port, path, 120, body=body)
        if rc:
            return self.unreachable()
        return Reply(raw.rstrip("\n"), 0 if status == "200" else 2 if object_of(raw).get("need") == "choose" else 1)

    def viewer(self):
        return plan.viewer_at(self.port)

    def mark_recent(self):
        self.seats.mark_recent(self.key, self.port)

    def run_lifecycle(self, command, args, shared):
        words = args + shared if command in FINDS_REPOSITORY else args
        result, code = self.launcher.run(command, words, self.port, self.key)
        return respond(result, code) if isinstance(result, dict) else Reply(result, code)

    def needs_start(self, target):
        root = repo_root(target) if os.path.isfile(target) else None
        if not root:
            return False
        module, problem = plan.locate_module(root, target)
        status = self.seats.status(self.port) if not problem else ""
        return bool(status and not plan.hosts(status, module))

    def with_servers(self, raw):
        return plan.with_servers(raw, self.seats.repo_servers(self.key)) if self.key else raw

    def start_for(self, file, timeout):
        result, code, port = self.launcher.start_for(file, timeout, self.port if self.explicit_port else "")
        if port:
            self.port = port
        reply = respond(result, code) if isinstance(result, dict) else Reply(result, code)
        return reply, port is not None
