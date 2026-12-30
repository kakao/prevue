import json

from clients.agent.contract import COMMANDS, SHARED
from clients.agent.reply import Reply
from launcher.lifecycle import REQUEST_LIMIT
from launcher.prevue_result import exit_code
from launcher.seats import object_of

SHARED_NAMES = {arg["name"] for arg in SHARED}
READ_LIMIT = 5


def body_of(command, given, call):
    sent = {key: value for key, value in given.items() if key not in SHARED_NAMES}
    if call.detail and any(arg["name"] == "detail" for arg in COMMANDS[command]["args"]):
        sent["detail"] = True
    return json.dumps(dict(sent, by=call.by), ensure_ascii=False)


def alive(seats, port):
    return not seats.checked_request(port, "/status", 2, fail=True)[2]


def send(seats, port, command, given, call):
    method, path = (COMMANDS[command]["route"][key] for key in ("method", "path"))
    posts = method == "POST"
    limit = REQUEST_LIMIT + given.get("timeout", 0) if posts else READ_LIMIT
    raw, status, failed = seats.checked_request(port, path, limit, body_of(command, given, call) if posts else None)
    data = object_of(raw)
    if failed or (not posts and status != "200" and "exitCode" not in data):
        return None
    return Reply(raw.rstrip("\n"), exit_code(data, status))
