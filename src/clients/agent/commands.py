import os
import re
import subprocess
from typing import NamedTuple

from clients.agent import transport
from clients.agent.contract import COMMANDS, LANGUAGE, LOCATORS
from clients.agent.discovery import discover
from clients.agent.reply import Reply, error, respond
from launcher import preview_names, prevue_plan as plan
from launcher.auth import AuthenticationFailed
from launcher.call import AGENT, Call, worker_argv
from launcher.lifecycle import Launcher, open_viewer, sandbox_response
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


class Execution:
    def __init__(self, call, spawn=None):
        self.call = call
        self.spawn = spawn
        self.launcher = Launcher(call, spawn or subprocess.run)
        self.seats = self.launcher.seats

    def unreachable(self, target):
        response = self.launcher.unreachable(target.port)
        return respond(response, 3) if isinstance(response, dict) else Reply(response, 3)

    def request(self, target, command, given):
        return transport.send(self.seats, target.port, command, given, self.call) or self.unreachable(target)

    def viewer(self, target):
        return plan.viewer_at(target.port, self.call.lang)

    def work(self, command, given, port, key=""):
        return self.spawn(worker_argv(self.call, command, given, port, key), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          encoding="utf-8", errors="replace")

    def run_launcher(self, target, command, given):
        if self.spawn:
            done = self.work(command, given, target.port, target.key)
            return Reply(done.stdout.rstrip("\n"), done.returncode, done.stderr)
        return respond(*self.launcher.run(command, given, target.port, target.key))

    def needs_start(self, target, file):
        root = repo_root(file) if os.path.isfile(file) else None
        if not root:
            return False
        module, problem = plan.locate_module(root, file)
        status = self.seats.status(target.port, selected=True) if not problem else ""
        return bool(status and not plan.hosts(status, module))

    def start(self, target, given, file, name=""):
        port = target.port if target.explicit else ""
        asked = {"file": file, "timeout": given["timeout"], "name": name, **kept(given, "index", "params")}
        if self.spawn:
            done = self.work("autostart", asked, port)
            answer = object_of(done.stdout)
            if not answer:
                return Reply(done.stdout, done.returncode or 1, done.stderr), None
            reply, started = respond(answer["result"], answer["code"], done.stderr), answer["port"]
        else:
            result, code, started = self.launcher.start_for(explicit_port=port, **asked)
            reply = respond(result, code)
        return reply, target._replace(port=started) if started else None


def show(execution, target, given):
    asked = given["target"]
    if execution.needs_start(target, asked):
        return start_and_show(execution, target, given)
    reply = execution.request(target, "show", given)
    if reply.code == 3 and os.path.isfile(asked):
        return start_and_show(execution, target, given)
    if not os.path.isabs(asked) and object_of(reply.text).get("server") is False:
        return show_by_name(execution, target, given) or reply
    return shown(execution, target, reply)


def start_and_show(execution, target, given, file=""):
    reply, started = execution.start(target, given, file or given["target"], given["target"] if file else "")
    answer = object_of(reply.text)
    if not started or answer.get("authenticationFailed"):
        return reply
    if "outcome" not in answer:
        return show_unanswered(execution, started, given, reply)._replace(log=reply.log)
    extra = {"preparationViewer", "reattached", "log"}
    own = {key: value for key, value in answer.items() if key not in extra}
    return respond(placed(own, started=True, **unopened(answer)), reply.code, reply.log)


def show_unanswered(execution, target, given, started):
    if execution.needs_start(target, given["target"]):
        return started
    reply = execution.request(target, "show", given)
    if reply.code == 3:
        return started
    return shown(execution, target, reply, started=True, **unopened(object_of(started.text)))


def shown(execution, target, reply, **started):
    answer, more = object_of(reply.text), {}
    if not answer:
        return reply
    if answer.get("tab"):
        execution.seats.mark_recent(target.key, target.port)
        more = {"viewer": execution.viewer(target), **kept(answer, "closedTab")}
    more.update(started)
    if started and answer.get("ok") is False:
        more["viewer"] = execution.viewer(target)
    return respond(placed(answer, **more), reply.code)


def kept(answer, *keys):
    return {key: answer[key] for key in keys if key in answer}


def unopened(answer):
    return {"opened": False} if answer.get("opened") is False else {}


def show_by_name(execution, target, given):
    name = given["target"]
    root = repo_root(given.get("project") or execution.call.cwd)
    if not root:
        return None
    found = preview_names.find(root, name)
    if not found:
        return error(say("tabs.fqnNoSource" if "." in name else "tabs.notFqn", target=name), 1)
    if len(found) > 1:
        return error(say("tabs.fqnMany", target=name, candidates=", ".join(found)), 1, candidates=list(found))
    file, = found.values()
    reply = start_and_show(execution, target, given, file)
    answer = object_of(reply.text)
    return respond(plan.by_name(answer, file, name, root, **kept(given, "index", "params")), reply.code, reply.log) if answer else reply


def previews(execution, target, given):
    reply = execution.request(target, "previews", given)
    if reply.code != 3 or not given.get("of"):
        return reply
    return respond(plan.previews_without_server(object_of(reply.text), given["of"]), 3)


def open_command(execution, target, _given):
    if not transport.alive(execution.seats, target.port):
        return execution.unreachable(target)
    url = execution.viewer(target)
    out = {"ok": True, "viewer": url}
    if not open_viewer(url, os.environ.get("NO_OPEN") == "1"):
        out.update(opened=False, message="The browser could not open the viewer. Report this and stop. The address alone cannot authenticate.")
    return respond(out)


def status(execution, target, given):
    reply = execution.request(target, "status", given)
    if reply.code or not target.key:
        return reply
    return Reply(plan.with_servers(reply.text, execution.seats.repo_servers(target.key), execution.call.lang))


def selection(execution, target, given):
    reply = execution.request(target, "selection", given)
    return Reply(object_of(reply.text)["ref"]) if given.get("ref") and not reply.code else reply


OWN = {"show": show, "previews": previews, "open": open_command, "status": status, "selection": selection}


def replied(execution, command, given, port):
    target = discover(execution.launcher, command, given, port)
    if isinstance(target, Reply):
        return target
    if COMMANDS[command]["runs"] == "launcher":
        return execution.run_launcher(target, command, given)
    own = OWN.get(command)
    return own(execution, target, given) if own else execution.request(target, command, given)


def run(command, given, call, port="", spawn=None):
    call = call._replace(lang=given.get("lang") or call.lang, detail=bool(given.get("detail")) or call.detail)
    if not re.fullmatch(r"[1-9][0-9]*", str(call.port_base)):
        return answered(command, error("PREVUE_PORT_BASE takes a port number"), call.lang)
    call = call._replace(port_base=int(call.port_base))
    try:
        blocked = sandbox_response(command)
        reply = respond(blocked, 1) if blocked else replied(Execution(call, spawn), command, given, port or os.environ.get("PREVUE_PORT", ""))
    except AuthenticationFailed as failure:
        reply = respond(failure.response(), 3)
    return answered(command, reply, call.lang)
