import os
import re
from typing import NamedTuple

from clients.agent.client import Client, Reply, error, respond, sandbox_reply
from clients.agent.contract import COMMANDS, LANGUAGE, LOCATORS
from launcher import preview_names, prevue_plan as plan
from launcher.auth import AuthenticationFailed
from launcher.call import AGENT, Call
from launcher.lifecycle import open_viewer
from launcher.prevue_prepare import say
from launcher.prevue_result import placed, sealed
from launcher.seats import object_of, repo_root


class Answer(NamedTuple):
    text: str
    data: dict
    code: int
    log: str = ""


def call_of(cwd, env, lang="", detail=False, mcp=False):
    inherited = env.get("PREVUE_LANG", "")
    return Call(cwd=cwd, lang=lang or (inherited if LANGUAGE.fullmatch(inherited) else ""),
                detail=detail or env.get("PREVUE_DETAIL") == "1", mcp=mcp, by=env.get("PREVUE_BY") or AGENT,
                port_base=env.get("PREVUE_PORT_BASE") or "8791")


def located(value):
    return bool(value) and (isinstance(value, list) or os.path.isabs(value))


def addressed(slot, repo, lang):
    arguments, spec = slot["arguments"], COMMANDS[slot["tool"]]
    if not spec["takesProject"] or any(located(arguments.get(arg["name"])) for arg in spec["args"] if arg["kind"] in LOCATORS):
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


def show(client, given, started=None):
    if client.needs_start(given["target"]):
        return started or start_for(client, given)
    reply = client.request("show", given)
    if reply.code == 3 and (started or os.path.isfile(given["target"])):
        return started or start_for(client, given)
    if not os.path.isabs(given["target"]) and object_of(reply.text).get("server") is False:
        return show_by_name(client, given) or reply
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


def show_by_name(client, given):
    name = given["target"]
    root = repo_root(given.get("project") or client.call.cwd)
    if not root:
        return None
    found = preview_names.find(root, name)
    if not found:
        return error(say("tabs.fqnNoSource" if "." in name else "tabs.notFqn", target=name), 1)
    if len(found) > 1:
        return error(say("tabs.fqnMany", target=name, candidates=", ".join(found)), 1, candidates=list(found))
    file, = found.values()
    reply = start_for(client, given, file)
    answer = object_of(reply.text)
    return respond(plan.by_name(answer, file, name, root, **kept(given, "index", "params")), reply.code, reply.log) if answer else reply


def start_for(client, given, file=""):
    index = given.get("index")
    name = given["target"] + ("" if index is None else f"#{index}") if file else ""
    reply, attempted = client.start_for(file or given["target"], given["timeout"], name)
    if not attempted:
        return reply
    shown = object_of(reply.text)
    if shown.get("authenticationFailed"):
        return reply
    if "outcome" in shown and (name or index is None) and not given.get("params"):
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
