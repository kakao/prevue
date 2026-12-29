import json
import os
from pathlib import Path
import signal
import sys

SRC = Path(__file__).resolve().parents[1] / "src"


def execute(name, arguments, port=""):
    from clients.sdk import commands
    from clients.sdk.contract import validate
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


def _run_child(request):
    def interrupted(*_):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, interrupted)
    try:
        return emit(execute(*json.loads(request)))
    except KeyboardInterrupt:
        return 130


def plugin_sdk(plugin):
    # 소스만 갱신한 뒤에도 이전에 구운 서버를 그 설치의 SDK로 정리한다.
    runtime = plugin / "runtime"
    if not runtime.exists() and (plugin / "cli/launcher/locations.py").is_file():
        return plugin / "cli"
    return runtime


def sdk_argv(name, arguments, *, port="", tree=SRC):
    code = "import sys; sys.path[:0] = sys.argv[1:3]; import dev_client; sys.exit(dev_client._run_child(sys.argv[3]))"
    return [sys.executable, "-c", code, str(Path(__file__).resolve().parent), str(tree),
            json.dumps([name, arguments, port], default=os.fspath)]
