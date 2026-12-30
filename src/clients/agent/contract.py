import json
import os
import re

from launcher.locations import CONTRACT

TABLE = json.loads(CONTRACT.read_text(encoding="utf-8"))
SHARED = TABLE["shared"]
COMMANDS = {spec["name"]: spec for spec in TABLE["commands"]}
LANGUAGE = re.compile(r"[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*")
FQN = re.compile(r"[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*(#[0-9]+)?")
NUMBER = re.compile(r"-?((0|[1-9][0-9]*)(\.[0-9]*)?|\.[0-9]+)")
MINUTES = re.compile(r"[0-9]{1,9}m?")
PARAM_KEY = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")

LOCATORS = ("path", "target", "files")


class Refusal(Exception):
    pass


def all_args(spec):
    return spec["args"] + [arg for arg in SHARED if spec["takesProject"] or arg["name"] != "project"]


def paths_of(name, given):
    found = []
    for arg in COMMANDS[name]["args"]:
        value = given.get(arg["name"])
        if arg["kind"] in LOCATORS and value:
            found += value if isinstance(value, list) else [value]
    return found + ([given["project"]] if given.get("project") else [])


def in_range(arg, value, name):
    if value < arg.get("min", value) or value > arg.get("max", value):
        bounds = f"from {arg.get('min')} to {arg['max']}" if "max" in arg else f"{arg['min']} or more"
        raise Refusal(f"{name} must be {bounds}")
    return value


def plain(text, name):
    if not text or text.startswith("-"):
        raise Refusal(f"{name} must be a non-empty string that doesn't start with -")
    return text


def checked_text(arg, text, name):
    kind = arg["kind"]
    if kind == "choice" and text not in arg["choices"]:
        raise Refusal(f"{name} must be one of " + ", ".join(arg["choices"]))
    if kind == "minutes" and not MINUTES.fullmatch(text):
        raise Refusal(f"{name} takes minutes without use before the server shuts down, such as 60 or 60m (0 keeps it up)")
    if kind == "language" and not LANGUAGE.fullmatch(text):
        raise Refusal(f"{name} takes a language tag such as ko, en or pt-BR")
    if kind == "text":
        return text
    return plain(text, name)


def check_paths(arg, value):
    if not isinstance(value, str) or not os.path.isabs(value):
        raise Refusal(f"{arg['name']} must be an absolute path")
    return value


def check(arg, value):
    name, kind = arg["name"], arg["kind"]
    if kind == "switch":
        if type(value) is not bool:
            raise Refusal(f"{name} must be true or false")
        return value
    if kind in ("count", "number"):
        if type(value) is bool or not isinstance(value, int if kind == "count" else (int, float)):
            raise Refusal(f"{name} must be a {'whole ' if kind == 'count' else ''}number")
        if not NUMBER.fullmatch(repr(value)):
            raise Refusal(f"{name} must be a plain number")
        return in_range(arg, value, name)
    if kind == "files":
        if not isinstance(value, list):
            raise Refusal(f"{name} must be a list")
        return [check_paths(arg, item) for item in value]
    if kind == "pairs":
        if not isinstance(value, dict) or not all(PARAM_KEY.fullmatch(k) and isinstance(v, str) for k, v in value.items()):
            raise Refusal(f"{name} must map identifier keys to string values")
        return value
    if kind in ("path", "output"):
        return check_paths(arg, value)
    if kind == "target":
        if isinstance(value, str) and (os.path.isabs(value) or FQN.fullmatch(value)):
            return value
        raise Refusal(f"{name} must be an absolute file path, a function FQN or a function name")
    if not isinstance(value, str):
        raise Refusal(f"{name} must be a string")
    return checked_text(arg, value, name)


def validate(name, arguments):
    spec = COMMANDS[name]
    known = {arg["name"]: arg for arg in all_args(spec)}
    unknown = sorted(set(arguments) - set(known))
    if unknown:
        raise Refusal("unknown argument: " + ", ".join(unknown))
    given = {}
    for key, value in arguments.items():
        value = check(known[key], value)
        if value is not False:
            given[key] = value
        elif known[key].get("opposite"):
            given[known[key]["opposite"]] = True
    if "project" in given and not os.path.isdir(given["project"]):
        raise Refusal("project must be the absolute path of an existing directory")
    missing = [arg["name"] for arg in spec["args"] if arg["required"] and arg["name"] not in given]
    if missing:
        raise Refusal(f"{spec['name']} needs " + ", ".join(missing))
    for rule in spec["rules"]:
        keep(spec["name"], rule, given)
    for arg in spec["args"]:
        if "default" in arg:
            given.setdefault(arg["name"], arg["default"])
    return given


def keep(command, rule, given):
    groups = [" and ".join(group) for group in rule["of"]]
    touched = [any(key in given for key in group) for group in rule["of"]]
    whole = [all(key in given for key in group) for group in rule["of"]]
    if rule["rule"] == "exactlyOne" and (sum(touched) != 1 or touched != whole):
        raise Refusal(f"{command} takes " + ", or ".join(groups))
    if rule["rule"] == "atLeastOne" and not any(whole):
        raise Refusal(f"{command} needs " + " or ".join(groups))
    if rule["rule"] == "notBoth" and sum(touched) > 1:
        raise Refusal(" and ".join(groups) + " can't both be set")
    if rule["rule"] == "onlyWith" and whole[0] and not whole[1]:
        raise Refusal(f"{groups[0]} goes with {groups[1]}")
