from typing import NamedTuple

from clients.agent.contract import paths_of
from clients.agent.reply import error, respond
from launcher import prevue_plan as plan
from launcher.lifecycle import NO_FREE_SEAT
from launcher.runtime import NETWORK_BLOCKED
from launcher.seats import key_of, key_of_status, repo_key, repo_root, target_of

FINDS_REPOSITORY = {"doctor", "setup", "warmup", "paths"}


class Target(NamedTuple):
    port: str
    key: str = ""
    explicit: bool = False


def discover(launcher, command, given, port=""):
    if port:
        return Target(port, explicit=True), None
    default = Target(str(launcher.call.port_base))
    if command in FINDS_REPOSITORY or command == "stop" and (given.get("all") or given.get("mine")):
        return default, None
    paths = paths_of(command, given)
    key = key_of(paths)
    if not key and given.get("project"):
        return None, error("No Gradle repository at " + given["project"])
    key = key or working_key(launcher, command)
    if not key:
        return only_server(launcher.seats, command, given)
    seat = launcher.seats.choose(key, *target_of(paths))
    return (Target(seat, key), None) if seat else (None, error(NO_FREE_SEAT, 3))


def working_key(launcher, command):
    root = repo_root(launcher.call.cwd)
    if not root:
        return ""
    key = repo_key(root)
    seat = launcher.seats.choose(key)
    known = (seat and key_of_status(launcher.seats.status(seat)) or command == "previews"
             or command == "stop" and launcher.preparing(key).exists())
    return key if known else ""


def only_server(seats, command, given):
    servers = seats.live()
    if len(servers) == 1:
        return Target(servers[0][0]), None
    if servers:
        return None, error("Can't tell which repository — point at it with a file path or the project argument",
                           servers=[{"port": int(port), "repo": repo} for port, _, repo in servers])
    unreachable = seats.unreachable()
    if unreachable:
        return None, error(NETWORK_BLOCKED, 3, unreachable=list(map(int, unreachable)), networkBlocked=True)
    if command == "previews" and given.get("of"):
        return None, respond(plan.previews_without_server({"ok": False, "server": False}, given["of"]), 3)
    return None, error("No running server — point at a file path or the project argument to find that repository's seat", 3)
