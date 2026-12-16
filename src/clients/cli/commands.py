import os
import time

from clients.sdk.client import Reply, error, object_of, open_viewer, previews_of, respond, wait_view
from clients.sdk.contract import COMMANDS, SHARED

SHARED_NAMES = {arg["name"] for arg in SHARED}


def transformed(result, viewer="", shown=None):
    value, code = wait_view(result.text, viewer, shown)
    return respond(value, result.code or code) if isinstance(value, dict) else Reply(value, result.code or code)


def detailed(given):
    if given.get("detail"):
        os.environ["PREVUE_DETAIL"] = "1"


def forward(client, spec, given):
    path = spec["route"]["path"]
    if spec["route"]["method"] == "POST":
        return client.post(path, {key: value for key, value in given.items() if key not in SHARED_NAMES})
    raw, _, code = client.get(path)
    return client.unreachable() if code else Reply(raw)


def show(client, given, start_reply=None):
    detailed(given)
    target, timeout = given["target"], given["timeout"]
    if client.needs_start(target):
        return start_reply or start_for(client, given)
    result = client.post("/show", {key: given[key] for key in ("target", "index", "params") if key in given})
    if not result.code:
        client.mark_recent()
    if result.code == 3 and os.path.isfile(target):
        return start_reply or start_for(client, given)
    shown = object_of(result.text)
    if start_reply and shown:
        shown["started"] = True
        if object_of(start_reply.text).get("opened") is False:
            shown["opened"] = False
        result = respond(shown, result.code)
    if result.code != 3 and shown.get("board"):
        result = client.post("/wait", {"files": [target], "timeout": timeout})
        if result.code != 3:
            return transformed(result, client.viewer(), shown)
    return result


def start_for(client, given):
    reply, attempted = client.start_for(given["target"], given["timeout"])
    return show(client, given, start_reply=reply) if attempted else reply


def wait(client, given):
    detailed(given)
    return transformed(client.post("/wait", {"files": given.get("files", []), "timeout": given["timeout"]}))


def previews(client, given):
    of = given.get("of")
    if not of:
        return client.post("/previews", {"file": given["file"]})
    for _ in range(50):
        out = client.post("/previews", {"of": of})
        if out.code or object_of(out.text).get("ready") is not False:
            break
        time.sleep(0.2)
    found = object_of(out.text)
    return respond(*previews_of(found, of, out.code)) if found else Reply(out.text, out.code or 1)


def open_command(client, given):
    if client.get("/status", 2)[2]:
        return client.unreachable()
    url = client.viewer()
    out = {"ok": True, "viewer": url}
    if not open_viewer(url, os.environ.get("NO_OPEN") == "1"):
        out.update(opened=False, message="This shell can't open a browser — give the person the viewer address as a link")
    return respond(out)


def status(client, given):
    reply = forward(client, COMMANDS["status"], given)
    return reply if reply.code else Reply(client.with_servers(reply.text))


def selection(client, given):
    raw, http, code = client.get("/selection", fail=False)
    if code:
        return error(f"Couldn't reach the server ({client.base})", 3)
    if http != "200":
        return Reply(raw, 1)
    return Reply(object_of(raw)["ref"] if given.get("ref") else raw)


JUDGED = {"show": show, "wait": wait, "previews": previews, "open": open_command, "status": status, "selection": selection}


def run(client, command, given, words, shared):
    spec = COMMANDS[command]
    if spec["runs"] == "launcher":
        return client.run_lifecycle(command, words + (shared if takes_project(spec) else []))
    judged = JUDGED.get(command)
    return judged(client, given) if judged else forward(client, spec, given)


def takes_project(spec):
    return any("--project " in line for line in spec["usage"])
