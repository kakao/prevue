import json
import os
import re

from launcher.locations import CONTRACT
from launcher.seats import absolute, working_directory

TABLE = json.loads(CONTRACT.read_text(encoding="utf-8"))
SHARED = TABLE["shared"]
COMMANDS = {spec["name"]: spec for spec in TABLE["commands"]}
LANGUAGE = re.compile(r"[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*")
FQN = re.compile(r"[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*(#[0-9]+)?")
NUMBER = re.compile(r"-?((0|[1-9][0-9]*)(\.[0-9]*)?|\.[0-9]+)")
MINUTES = re.compile(r"[0-9]{1,9}m?")
PARAM_KEY = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
GLOBAL_WORDS = ("-h", "--help", "--port", *(arg["flag"] for arg in SHARED))


LOCATORS = ("path", "target", "files")


class UsageError(Exception):
    pass


class Refusal(UsageError):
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


def label(arg):
    return arg.get("flag") or arg["name"]


def in_range(arg, value, name):
    if value < arg.get("min", value) or value > arg.get("max", value):
        bounds = f"from {arg.get('min')} to {arg['max']}" if "max" in arg else f"{arg['min']} or more"
        raise Refusal(f"{name} must be {bounds}")
    return value


def plain(arg, text, name):
    if not text or text.startswith("-"):
        raise Refusal(f"{name} must be a non-empty string that doesn't start with -")
    return text


def number(text):
    value = float(text)
    return int(value) if value.is_integer() and "." not in text else value


def from_word(arg, text):
    name, kind = label(arg), arg["kind"]
    if kind in ("path", "output", "files"):
        plain(arg, text, name)
        return text if text.startswith("/") else os.path.normpath(absolute(text, existing=False) or os.path.join(working_directory(), text))
    if kind == "target":
        plain(arg, text, name)
        place, mark, index = (text, "", "") if os.path.exists(text) else text.partition("#")
        return (absolute(place, existing=False) or place) + mark + index if place and not text.startswith("/") and os.path.exists(place) else text
    if kind == "pairs":
        key, separator, value = text.partition("=")
        if not separator or not PARAM_KEY.fullmatch(key):
            raise Refusal(f"{name} takes key=value")
        return {key: value}
    if kind == "count":
        digits = text.removesuffix(arg.get("unit", "")) if arg.get("unit") else text
        if not re.fullmatch(r"[0-9]+", digits):
            raise Refusal(f"{name} takes a whole number")
        return in_range(arg, int(digits), name)
    if kind == "number":
        if not NUMBER.fullmatch(text):
            raise Refusal(f"{name} takes a number")
        return in_range(arg, number(text), name)
    return checked_text(arg, text, name)


def checked_text(arg, text, name, structured=False):
    kind = arg["kind"]
    if kind == "choice" and text not in arg["choices"]:
        raise Refusal(f"{name} must be one of " + ", ".join(arg["choices"]))
    if kind == "minutes" and not MINUTES.fullmatch(text):
        raise Refusal(f"{name} takes minutes without use before the server shuts down, such as 60 or 60m (0 keeps it up)")
    if kind == "language" and not LANGUAGE.fullmatch(text):
        raise Refusal(f"{name} takes a language tag such as ko, en or pt-BR")
    if kind == "text":
        if text in GLOBAL_WORDS:
            if structured:
                raise Refusal(f"{name} cannot be a reserved option")
            raise Refusal(f"{name} must be a string other than " + ", ".join(GLOBAL_WORDS))
        return text
    return plain(arg, text, name)


def slot_for(spec, word, given):
    slots = [arg for arg in spec["args"] if "flag" not in arg and (arg["name"] not in given or arg["kind"] == "files")]
    for arg in slots:
        if arg["kind"] == "text" or word in arg.get("choices", ()):
            return arg
    if word.startswith("-") and not (NUMBER.fullmatch(word) and any(arg["kind"] == "number" for arg in slots)):
        raise Refusal(f"{spec['name']} has no option {word}")
    if not slots:
        hint = " — point at the repository with --project" if os.path.exists(word) else ""
        raise Refusal(f"{spec['name']} doesn't take {word!r}{hint}")
    return next((arg for arg in slots if "choices" not in arg), slots[0])


def parse(name, words):
    spec, given = COMMANDS[name], {}
    flags = {arg["flag"]: arg for arg in all_args(spec) if "flag" in arg}
    rest = iter(words)
    for word in rest:
        arg = flags.get(word)
        if arg and arg["kind"] == "switch":
            given[arg["name"]] = True
            continue
        if arg:
            word = next(rest, "")
            if not word:
                raise Refusal(f"{arg['flag']} needs a value" if arg["kind"] != "minutes" else f"{arg['flag']} takes minutes")
        arg = arg or slot_for(spec, word, given)
        value = from_word(arg, word)
        if arg["kind"] == "files":
            given.setdefault(arg["name"], []).append(value)
        elif arg["kind"] == "pairs":
            given.setdefault(arg["name"], {}).update(value)
        else:
            given[arg["name"]] = value
    return completed(spec, given)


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
    return checked_text(arg, value, name, structured=True)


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
    return completed(spec, given, structured=True)


def completed(spec, given, structured=False):
    if "project" in given and not os.path.isdir(given["project"]):
        raise Refusal("project must be the absolute path of an existing directory")
    labels = {arg["name"]: arg["name"] if structured else label(arg) for arg in spec["args"]}
    missing = [labels[arg["name"]] for arg in spec["args"] if arg["required"] and arg["name"] not in given]
    if missing:
        raise Refusal(f"{spec['name']} needs " + ", ".join(missing))
    for rule in spec["rules"]:
        keep(spec["name"], rule, given, labels)
    for arg in spec["args"]:
        if "default" in arg:
            given.setdefault(arg["name"], arg["default"])
    return given


def keep(command, rule, given, labels):
    groups = [" and ".join(labels[key] for key in group) for group in rule["of"]]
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
