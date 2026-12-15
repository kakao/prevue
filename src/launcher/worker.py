import json
import os
from pathlib import Path
import re
import signal
import sys

sys.path.insert(0, str(Path(os.path.abspath(__file__)).parents[1]))

from launcher.lifecycle import Launcher, sandbox_response
from launcher.locations import DIST
from launcher.prevue_result import envelope
from launcher.runtime import UsageError
from launcher.seats import key_from_args, target_of_args


def main(command, args):
    port_base = os.environ.get("PREVUE_PORT_BASE") or "8791"
    if not re.fullmatch(r"[1-9][0-9]*", port_base):
        return 2
    os.environ["PREVUE_DIST"] = str(DIST)
    blocked = sandbox_response(command)
    if blocked:
        sys.stdout.write(envelope(command, 1, json.dumps(blocked, ensure_ascii=False) + "\n"))
        return 1
    launcher = Launcher(int(port_base))
    port = os.environ.get("PREVUE_PORT", "")
    remaining = []
    it = iter(args)
    for arg in it:
        if arg == "--port":
            port = next(it, "")
        else:
            remaining.append(arg)
    key = ""
    if command == "start" and not port:
        key = key_from_args(remaining)
        if key:
            port = launcher.seats.choose(key, *target_of_args(remaining))
            if not port:
                print(json.dumps({"ok": False, "error": "No free seat — all ten seats are held by other repositories. Give one with --port"}))
                return 3
    try:
        result, code = launcher.run(command, remaining, port or port_base, key)
    except UsageError:
        return 2
    if result:
        text = json.dumps(result, ensure_ascii=False) if isinstance(result, dict) else result
        sys.stdout.write(envelope(command, code, text.rstrip("\n") + "\n"))
    return code


def interrupted(_signal, _frame):
    raise KeyboardInterrupt


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, interrupted)
    try:
        sys.exit(main(sys.argv[1], sys.argv[2:]))
    except KeyboardInterrupt:
        sys.exit(130)
