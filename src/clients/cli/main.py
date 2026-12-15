import os
from pathlib import Path
import re
import signal
import sys

sys.path.insert(0, str(Path(os.path.abspath(__file__)).parents[2]))

from clients.cli.commands import COMMANDS
from clients.cli.prevue_envelope import envelope
from clients.sdk.client import Client, DIST, HELP, LIFECYCLE, UsageError, arguments, error, sandbox_reply

LANGUAGE = r"[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*"


def help_text(topic):
    path = HELP / f"{topic}.txt"
    if topic not in {p.stem for p in HELP.glob("*.txt")}:
        path = HELP / "index.txt"
    return path.read_text(encoding="utf-8")


def parse(args):
    lang = ""
    while args[:1] == ["--lang"]:
        if len(args) < 2:
            raise UsageError
        lang, args = args[1], args[2:]
    if not args:
        raise UsageError
    command, args = args[0], args[1:]
    if command in {"help", "-h", "--help"}:
        return None, args[0] if args else "index", lang
    if any(a in {"-h", "--help"} for a in args):
        return None, command, lang
    if command not in COMMANDS and command not in LIFECYCLE:
        raise UsageError
    return command, args, lang


def invoke(command, args, lang, port_base):
    blocked = sandbox_reply(command)
    if blocked:
        return blocked
    explicit = os.environ.get("PREVUE_PORT", "")
    remaining = []
    for option, value in arguments(args, {"--port", "--lang"}, set()):
        if option == "--lang":
            lang = value
        elif option == "--port":
            explicit = value
        else:
            remaining.append(value)
    inherited = os.environ.get("PREVUE_LANG", "")
    if lang and not re.fullmatch(LANGUAGE, lang):
        return error("--lang takes a language tag such as ko, en or pt-BR")
    os.environ["PREVUE_LANG"] = lang or (inherited if re.fullmatch(LANGUAGE, inherited) else "")
    if command == "start":
        for i, arg in enumerate(remaining):
            if arg == "--idle" and (i + 1 == len(remaining) or not re.fullmatch(r"[0-9]{1,9}m?", remaining[i + 1])):
                return error("--idle takes minutes without use before the server shuts down, such as 60 or 60m (0 keeps it up)")
    client = Client(int(port_base), explicit or port_base, bool(explicit))
    failure = client.resolve(command, remaining)
    if failure:
        return failure
    if command in LIFECYCLE:
        return client.run_lifecycle(command, remaining)
    return COMMANDS[command](client, remaining)


def interrupted(_signal, _frame):
    raise KeyboardInterrupt


def main(args):
    os.environ["PREVUE_DIST"] = str(DIST)
    port_base = os.environ.get("PREVUE_PORT_BASE") or "8791"
    try:
        if not re.fullmatch(r"[1-9][0-9]*", port_base):
            result = error("PREVUE_PORT_BASE takes a port number", exitCode=2)
            print(result.text)
            return result.code
        command, args, lang = parse(args)
        if command is None:
            sys.stdout.write(help_text(args))
            return 0
        signal.signal(signal.SIGTERM, interrupted)
        result = invoke(command, args, lang, port_base)
    except UsageError:
        sys.stderr.write(help_text("index"))
        return 2
    except KeyboardInterrupt:
        return 130
    if result.text:
        text = result.text.rstrip("\n") + "\n"
        if not os.environ.get("PREVUE_ENVELOPED") and not (command == "start" and "--fg" in args):
            try:
                text = envelope(command, result.code, text)
            except (TypeError, AttributeError):
                pass
        sys.stdout.write(text)
    return result.code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
