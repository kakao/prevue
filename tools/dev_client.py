import json
import os
from pathlib import Path
import signal
import sys

SRC = Path(__file__).resolve().parents[1] / "src"


def execute(name, arguments, port="", *, tree=SRC):
    if tree != SRC and not (tree / "clients/agent").exists() and (tree / "clients/sdk").is_dir():
        from clients.sdk import commands
        from clients.sdk.contract import validate
    else:
        from clients.agent import commands
        from clients.agent.contract import validate
    from launcher.seats import working_directory

    return commands.run(name, validate(name, arguments), commands.call_of(working_directory(), os.environ), str(port))


def checkout(name, arguments):
    if sys.path[0] != str(SRC):
        sys.path.insert(0, str(SRC))
    return execute(name, arguments)


def emit(answer):
    if answer.text:
        print(answer.text)
    if answer.data is not None:
        print(json.dumps(answer.data, ensure_ascii=False))
    return answer.code


def _run_child(tree, request):
    def interrupted(*_):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, interrupted)
    try:
        return emit(execute(*json.loads(request), tree=Path(tree)))
    except KeyboardInterrupt:
        return 130


def plugin_sdk(plugin):
    runtime = plugin / "runtime"
    if not runtime.exists() and (plugin / "cli/launcher/locations.py").is_file():
        return plugin / "cli"
    return runtime


def sdk_argv(name, arguments, *, port="", tree=SRC):
    code = "import sys; sys.path[:0] = sys.argv[1:3]; import dev_client; sys.exit(dev_client._run_child(*sys.argv[2:]))"
    return [sys.executable, "-c", code, str(Path(__file__).resolve().parent), str(tree),
            json.dumps([name, arguments, port], default=os.fspath)]
