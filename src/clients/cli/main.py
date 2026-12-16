import os
from pathlib import Path
import re
import signal
import sys

sys.path.insert(0, str(Path(os.path.abspath(__file__)).parents[2]))

from clients.cli.commands import run
from clients.sdk.client import Client, DIST, HELP, UsageError, envelope, error, redirected, sandbox_reply
from clients.sdk.contract import COMMANDS, LANGUAGE, Refusal, parse as parse_arguments


def help_text(topic):
    path = HELP / f"{topic}.txt"
    if topic not in {p.stem for p in HELP.glob("*.txt")}:
        path = HELP / "index.txt"
    return path.read_text(encoding="utf-8")


def parse(args):
    lang = []
    while args[:1] == ["--lang"]:
        if len(args) < 2:
            raise UsageError
        lang, args = args[:2], args[2:]
    if not args:
        raise UsageError
    command, args = args[0], args[1:]
    if command in {"help", "-h", "--help"}:
        return None, args[0] if args else "index"
    if any(a in {"-h", "--help"} for a in args):
        return None, command
    if command not in COMMANDS:
        raise UsageError
    return command, lang + args


def without(words, flag):
    remaining, value = [], ""
    rest = iter(words)
    for word in rest:
        if word != flag:
            remaining.append(word)
            continue
        value = next(rest, "")
        if not value:
            raise Refusal(f"{flag} needs a value")
    return remaining, value


def refused(command, words, reason):
    other = redirected(command, words)
    if other:
        return other
    sys.stderr.write("\n".join(COMMANDS[command]["usage"]) + "\n")
    return error(str(reason))


def invoke(command, words, port_base):
    blocked = sandbox_reply(command)
    if blocked:
        return blocked
    inherited = os.environ.get("PREVUE_LANG", "")
    os.environ["PREVUE_LANG"] = inherited if LANGUAGE.fullmatch(inherited) else ""
    words, port = without(words, "--port")
    explicit = port or os.environ.get("PREVUE_PORT", "")
    plain, lang = without(words, "--lang")
    if lang and LANGUAGE.fullmatch(lang):
        os.environ["PREVUE_LANG"] = lang
    try:
        given = parse_arguments(command, words)
    except Refusal as reason:
        return refused(command, plain, reason)
    plain, project = without(plain, "--project")
    shared = ["--project", project] if project else []
    client = Client(int(port_base), explicit or port_base, bool(explicit))
    failure = client.resolve(command, plain + shared)
    if failure:
        return failure
    return run(client, command, given, plain, shared)


def interrupted(_signal, _frame):
    raise KeyboardInterrupt


def main(args):
    os.environ["PREVUE_DIST"] = str(DIST)
    port_base = os.environ.get("PREVUE_PORT_BASE") or "8791"
    command = None
    try:
        if not re.fullmatch(r"[1-9][0-9]*", port_base):
            result = error("PREVUE_PORT_BASE takes a port number", exitCode=2)
            print(result.text)
            return result.code
        command, words = parse(args)
        if command is None:
            sys.stdout.write(help_text(words))
            return 0
        signal.signal(signal.SIGTERM, interrupted)
        result = invoke(command, words, port_base)
    except Refusal as reason:
        result = refused(command, [], reason)
    except UsageError:
        sys.stderr.write(help_text("index"))
        return 2
    except KeyboardInterrupt:
        return 130
    if result.text:
        text = result.text.rstrip("\n") + "\n"
        if not os.environ.get("PREVUE_ENVELOPED"):
            try:
                text = envelope(command, result.code, text)
            except (TypeError, AttributeError):
                pass
        sys.stdout.write(text)
    return result.code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
