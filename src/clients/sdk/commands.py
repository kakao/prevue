import os
import re
from typing import NamedTuple

from clients.sdk.client import SHARED_NAMES, Client, Reply, error, respond, sandbox_reply
from clients.sdk.contract import COMMANDS, LANGUAGE, LOCATORS, Refusal, parse
from launcher import prevue_plan as plan
from launcher.auth import AuthenticationFailed
from launcher.call import Call
from launcher.lifecycle import open_viewer
from launcher.prevue_result import placed, sealed
from launcher.seats import object_of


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


def show(client, given, started=None):
    if client.needs_start(given["target"]):
        return started or start_for(client, given)
    reply = client.request("show", given)
    if reply.code == 3 and os.path.isfile(given["target"]):
        return started or start_for(client, given)
    shown, more = object_of(reply.text), {}
    if shown.get("tab"):
        client.mark_recent()
        more = {"viewer": client.viewer(), **kept(shown, "closedTab")}
    if started:
        more.update(started=True, **unopened(object_of(started.text)))
        if shown.get("ok") is False:
            more["viewer"] = client.viewer()
    return respond(placed(shown, **more), reply.code) if shown else reply


def kept(answer, *keys):
    return {key: answer[key] for key in keys if key in answer}


def unopened(answer):
    return {"opened": False} if answer.get("opened") is False else {}


def start_for(client, given):
    reply, attempted = client.start_for(given["target"], given["timeout"])
    if not attempted:
        return reply
    shown = object_of(reply.text)
    if shown.get("authenticationFailed"):
        return reply
    if "outcome" in shown and given.get("index") is None and not given.get("params"):
        extra = {"preparationViewer", "reattached", "log"}
        own = {key: value for key, value in shown.items() if key not in extra}
        return respond(placed(own, started=True, **unopened(shown)), reply.code, reply.log)
    return show(client, given, started=reply)._replace(log=reply.log)


def previews(client, given):
    reply = client.request("previews", given)
    if reply.code != 3 or not given.get("of"):
        return reply
    return respond(plan.previews_without_server(object_of(reply.text), given["of"]), 3)


def open_command(client, given):
    if not client.alive():
        return client.unreachable()
    url = client.viewer()
    out = {"ok": True, "viewer": url}
    if not open_viewer(url, os.environ.get("NO_OPEN") == "1"):
        out.update(opened=False, message="The browser could not open the viewer. Report this and stop. The address alone cannot authenticate.")
    return respond(out)


def status(client, given):
    reply = client.request("status", given)
    return reply if reply.code else Reply(client.with_servers(reply.text))


def selection(client, given):
    reply = client.request("selection", given)
    return Reply(object_of(reply.text)["ref"]) if given.get("ref") and not reply.code else reply


OWN = {"show": show, "previews": previews, "open": open_command, "status": status, "selection": selection}


def replied(client, command, given):
    failure = client.resolve(command, given)
    if failure:
        return failure
    if COMMANDS[command]["runs"] == "launcher":
        return client.run_lifecycle(command, given)
    own = OWN.get(command)
    return own(client, given) if own else client.request(command, given)


def run(command, given, call, port="", spawn=None):
    call = call._replace(lang=given.get("lang") or call.lang, detail=bool(given.get("detail")) or call.detail)
    if not re.fullmatch(r"[1-9][0-9]*", str(call.port_base)):
        return answered(command, error("PREVUE_PORT_BASE takes a port number"), call.lang)
    call = call._replace(port_base=int(call.port_base))
    try:
        reply = sandbox_reply(command) or replied(Client(call, port or os.environ.get("PREVUE_PORT", ""), spawn), command, given)
    except AuthenticationFailed as failure:
        reply = respond(failure.response(), 3)
    return answered(command, reply, call.lang)
