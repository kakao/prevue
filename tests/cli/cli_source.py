import json
import os
import signal
from pathlib import Path
import shutil
import sys

REPO = Path(__file__).resolve().parents[2]
SRC = REPO / "src"
sys.path[:0] = [str(SRC), str(REPO / "tools")]
from skill_eval_common import copy_python_client as copy_client


def emit(answer):
    if answer.text:
        print(answer.text)
    if answer.data is not None:
        print(json.dumps(answer.data, ensure_ascii=False))
    return answer.code


def _run_child(tree, request):
    def interrupted(*_):
        raise KeyboardInterrupt

    sys.path.insert(0, tree)
    signal.signal(signal.SIGTERM, interrupted)
    try:
        from clients.agent import commands
        from clients.agent.contract import validate
        from launcher.seats import working_directory
        name, arguments, port = json.loads(request)
        return emit(commands.run(name, validate(name, arguments), commands.call_of(working_directory(), os.environ), str(port)))
    except KeyboardInterrupt:
        return 130


def sdk_argv(name, arguments, *, port="", tree=SRC):
    if (Path(tree) / "clients/agent.js").is_file():
        return ["/bin/sh", str(SRC / "mcp/bin/node.sh"), str(REPO / "tools/dev_client.mts"),
                json.dumps([name, arguments, {"plugin": Path(tree).parent, "port": int(port) if port else None}], default=os.fspath)]
    code = "import sys; sys.path.insert(0, sys.argv[1]); import cli_source; sys.exit(cli_source._run_child(*sys.argv[2:]))"
    return [sys.executable, "-c", code, str(Path(__file__).resolve().parent), str(tree),
            json.dumps([name, arguments, port], default=os.fspath)]


def copy_checkout(root):
    for folder in ("clients/agent", "mcp", "contract", "launcher"):
        shutil.copytree(SRC / folder, Path(root) / "src" / folder,
                        ignore=shutil.ignore_patterns("__pycache__"))
    (Path(root) / "src/server").mkdir(exist_ok=True)
    return Path(root) / "src"


def next_call(out, key="next"):
    from clients.agent.commands import addressed
    slot = json.loads(json.dumps(out[key + "Call"]))
    addressed(slot, out.get("repo"), "")
    return slot
