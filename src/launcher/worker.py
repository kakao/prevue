import json
import os
from pathlib import Path
import signal
import sys

sys.path.insert(0, str(Path(os.path.abspath(__file__)).parents[1]))

from launcher.auth import AuthenticationFailed
from launcher.call import Call
from launcher.lifecycle import NO_FREE_SEAT, Launcher
from launcher.prevue_result import envelope
from launcher.seats import key_of, start_paths, target_of


def main(request):
    command, arguments, port, key = (request[name] for name in ("command", "arguments", "port", "key"))
    launcher = Launcher(Call(**request["call"]))
    if command == "autostart":
        try:
            result, code, port = launcher.start_for(explicit_port=port, **arguments)
        except AuthenticationFailed as failure:
            result, code, port = failure.response(), 3, None
        print(json.dumps({"result": result, "code": code, "port": port}, ensure_ascii=False))
        return code
    if command == "start":
        port = port or os.environ.get("PREVUE_PORT", "")
    if command == "start" and not port:
        paths = start_paths(arguments)
        key = key_of(paths)
        port = launcher.seats.choose(key, *target_of(paths)) if key else str(launcher.call.port_base)
        if not port:
            print(json.dumps({"ok": False, "error": NO_FREE_SEAT}))
            return 3
    result, code = launcher.run(command, arguments, port, key)
    if result:
        text = json.dumps(result, ensure_ascii=False) if isinstance(result, dict) else result
        sys.stdout.write(envelope(command, code, text.rstrip("\n") + "\n"))
    return code


def interrupted(_signal, _frame):
    raise KeyboardInterrupt


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    signal.signal(signal.SIGTERM, interrupted)
    try:
        sys.exit(main(json.loads(sys.argv[1])))
    except AuthenticationFailed as failure:
        print(json.dumps(failure.response()))
        sys.exit(3)
    except KeyboardInterrupt:
        sys.exit(130)
