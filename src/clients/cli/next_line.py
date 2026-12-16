import os
import shlex
import shutil

from clients.sdk.client import FINDS_REPOSITORY
from clients.sdk.contract import COMMANDS, SHARED
from launcher.locations import CLI

SELF = str(CLI.resolve())
LANG = next(arg["flag"] for arg in SHARED if arg["name"] == "lang")
PROJECT = next(arg["flag"] for arg in SHARED if arg["name"] == "project")


def caller():
    found = shutil.which("prevue")
    return "prevue" if found and os.path.realpath(found) == SELF else shlex.quote(SELF)


def listed(value):
    return value if isinstance(value, list) else [f"{k}={v}" for k, v in value.items()] if isinstance(value, dict) else [value]


def words(tool, arguments):
    declared = COMMANDS[tool]["args"]
    flags = {arg["name"]: arg["flag"] for arg in declared if "flag" in arg}
    if tool in FINDS_REPOSITORY:
        flags["project"] = PROJECT
    given = [(arg["name"], arguments[arg["name"]]) for arg in declared if arguments.get(arg["name"]) is not None]
    first = [str(item) for name, value in given if name not in flags for item in listed(value)]
    valued = [(flags[name], value) for name, value in arguments.items() if name in flags and value is not True and value is not False]
    pairs = [word for flag, value in valued for item in listed(value) for word in (flag, str(item))]
    switches = [flags[name] for name, value in arguments.items() if name in flags and value is True]
    return first, pairs, switches, [LANG, arguments["lang"]] if arguments.get("lang") else []


def line(slot, head="prevue"):
    first, pairs, switches, language = words(slot["tool"], slot["arguments"])
    parts = [head, slot["tool"], *(shlex.quote(word) for word in first + pairs)]
    if slot.get("choose"):
        flag = next(arg["flag"] for arg in COMMANDS[slot["tool"]]["args"] if arg["name"] == slot["choose"])
        parts += [flag, "<%s>" % "|".join(slot.get("options") or [])]
    text = " ".join(parts + switches + language)
    return text + "   # " + slot["note"] if slot.get("note") else text


def drawn(answer, head=None):
    out = {}
    for key, value in answer.items():
        if key in ("nextCall", "thenCall") and isinstance(value, dict):
            head = head or caller()
            out[key[:-len("Call")]] = line(value, head)
        out[key] = drawn(value, head) if key == "lastRun" and isinstance(value, dict) else value
    return out
