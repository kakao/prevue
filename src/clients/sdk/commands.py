import os
import re
import time
from typing import NamedTuple

from clients.sdk.client import Client, Reply, error, respond, sandbox_reply
from clients.sdk.contract import COMMANDS, LANGUAGE, LOCATORS, SHARED, Refusal, parse
from launcher import prevue_plan as plan
from launcher.call import Call
from launcher.lifecycle import open_viewer, wait_view
from launcher.prevue_result import sealed
from launcher.seats import object_of

SHARED_NAMES = {arg["name"] for arg in SHARED}


class Answer(NamedTuple):
    text: str
    data: dict
    code: int
    log: str = ""


def call_of(cwd, env, lang="", detail=False, mcp=False):
    inherited = env.get("PREVUE_LANG", "")
    return Call(cwd=cwd, lang=lang or (inherited if LANGUAGE.fullmatch(inherited) else ""),
                detail=detail or env.get("PREVUE_DETAIL") == "1", mcp=mcp, by=env.get("PREVUE_BY") or "cli",
                port_base=env.get("PREVUE_PORT_BASE") or "8791")


def addressed(slot, repo, lang):
    arguments, spec = slot["arguments"], COMMANDS[slot["tool"]]
    if not spec["takesProject"] or any(arguments.get(arg["name"]) for arg in spec["args"] if arg["kind"] in LOCATORS):
        arguments.pop("project", None)
    elif repo:
        arguments.setdefault("project", repo)
    if lang:
        arguments["lang"] = lang


def answered(command, reply, lang):
    text, data = sealed(command, reply.code, reply.text)
    for holder in (data, (data or {}).get("lastRun")):
        for key in ("nextCall", "thenCall"):
            if isinstance(holder, dict) and isinstance(holder.get(key), dict):
                addressed(holder[key], holder.get("repo"), lang)
    return Answer(text, data, reply.code, reply.log)


def redirected(command, words, lang=""):
    other = COMMANDS[command]["insteadOf"]
    if not other:
        return None
    own = {arg.get("flag") for arg in COMMANDS[command]["args"]}
    try:
        given = parse(other["command"], [word for word in words if word not in own])
    except Refusal:
        return None
    if not set(given) - SHARED_NAMES:
        return None
    return answered(command, respond({"ok": False, "error": other["reason"], "nextCall": plan.call(other["command"], **given)}, 2), lang)


def refused(command, reason, lang=""):
    return answered(command, error(str(reason)), lang)


def transformed(client, result, viewer="", shown=None):
    value, code = wait_view(result.text, viewer, shown, client.call.detail)
    return respond(value, result.code or code) if isinstance(value, dict) else Reply(value, result.code or code)


def forward(client, spec, given):
    path = spec["route"]["path"]
    if spec["route"]["method"] == "POST":
        return client.post(path, {key: value for key, value in given.items() if key not in SHARED_NAMES})
    raw, _, code = client.get(path)
    return client.unreachable() if code else Reply(raw)


def show(client, given, start_reply=None):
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
            return transformed(client, result, client.viewer(), shown)
    return result


def start_for(client, given):
    reply, attempted = client.start_for(given["target"], given["timeout"])
    return show(client, given, start_reply=reply)._replace(log=reply.log) if attempted else reply


def wait(client, given):
    return transformed(client, client.post("/wait", {"files": given.get("files", []), "timeout": given["timeout"]}))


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
    return respond(*plan.previews_of(found, of, out.code)) if found else Reply(out.text, out.code or 1)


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


def replied(client, command, given):
    failure = client.resolve(command, given)
    if failure:
        return failure
    spec = COMMANDS[command]
    if spec["runs"] == "launcher":
        return client.run_lifecycle(command, given)
    judged = JUDGED.get(command)
    return judged(client, given) if judged else forward(client, spec, given)


def run(command, given, call, port="", spawn=None):
    call = call._replace(lang=given.get("lang") or call.lang, detail=bool(given.get("detail")) or call.detail)
    if not re.fullmatch(r"[1-9][0-9]*", str(call.port_base)):
        return answered(command, error("PREVUE_PORT_BASE takes a port number"), call.lang)
    call = call._replace(port_base=int(call.port_base))
    reply = sandbox_reply(command) or replied(Client(call, port or os.environ.get("PREVUE_PORT", ""), spawn), command, given)
    return answered(command, reply, call.lang)
