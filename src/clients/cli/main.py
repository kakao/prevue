import json
import os
from pathlib import Path
import signal
import sys

sys.path.insert(0, str(Path(os.path.abspath(__file__)).parents[2]))

from clients.cli.next_line import drawn
from clients.sdk import commands
from clients.sdk.contract import COMMANDS, LANGUAGE, Refusal, UsageError, parse as parse_arguments
from launcher.locations import HELP
from launcher.seats import working_directory


def help_text(topic):
    path = HELP / f"{topic}.txt"
    if topic not in {p.stem for p in HELP.glob("*.txt")}:
        path = HELP / "index.txt"
    if path.stem == "index":
        lines = [line.removeprefix("prevue ") for spec in COMMANDS.values() for line in spec["usage"]]
        return "Usage: prevue <command> --help\n\n  " + "\n  ".join(lines) + """

Each response is one line of JSON. exitCode matches the CLI exit code.
  0 success
  1 failure, incomplete board or timeout
  2 usage or a choice is needed
  3 server unavailable or not ready
Read missing and ask before following next and then. If choose is present, fill in the person's choice.
nextCall and thenCall carry the same steps as tool names and arguments. Pass --lang on show and open.
The repository comes from a file path or --project, then the current directory, then a single running server.
For failure values and recovery, see prevue failures --help.
"""
    body = path.read_text(encoding="utf-8")
    if topic in COMMANDS:
        return "\n".join(COMMANDS[topic]["usage"]) + "\n\n" + body
    return body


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


def refused(command, words, reason, lang=""):
    other = commands.redirected(command, words, lang)
    if other:
        return other
    sys.stderr.write("\n".join(COMMANDS[command]["usage"]) + "\n")
    return commands.refused(command, reason, lang)


def invoke(command, words):
    words, port = without(words, "--port")
    plain, lang = without(words, "--lang")
    call = commands.call_of(working_directory(), os.environ, lang if LANGUAGE.fullmatch(lang) else "")
    try:
        given = parse_arguments(command, words)
    except Refusal as reason:
        return refused(command, plain, reason, call.lang)
    return commands.run(command, given, call, port)


def interrupted(_signal, _frame):
    raise KeyboardInterrupt


def main(args):
    command = None
    try:
        command, words = parse(args)
        if command is None:
            sys.stdout.write(help_text(words))
            return 0
        signal.signal(signal.SIGTERM, interrupted)
        answer = invoke(command, words)
    except Refusal as reason:
        answer = refused(command, [], reason)
    except UsageError:
        sys.stderr.write(help_text("index"))
        return 2
    except KeyboardInterrupt:
        return 130
    if answer.data is not None:
        lead = answer.text + "\n" if answer.text else ""
        sys.stdout.write(lead + json.dumps(drawn(answer.data), ensure_ascii=False) + "\n")
    elif answer.text:
        sys.stdout.write(answer.text.rstrip("\n") + "\n")
    return answer.code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
